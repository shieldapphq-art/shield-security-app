-- =====================================================
-- Phase 1 payments: venue billing methods + platform invoices
-- =====================================================
-- Adds per-venue billing configuration (card hold vs card capture vs invoice+DD)
-- and a platform_invoices table for the weekly invoice + Direct Debit rail.
-- The invoice/DD rail is gated in code behind INVOICE_DD_ENABLED; this migration
-- only provisions the schema so it can be switched on without a further deploy.

-- 1. Venue billing configuration -----------------------------------------------

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS billing_method TEXT NOT NULL DEFAULT 'card_capture'
    CHECK (billing_method IN ('card_hold', 'card_capture', 'invoice_dd'));

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS dd_mandate_status TEXT NOT NULL DEFAULT 'none'
    CHECK (dd_mandate_status IN ('none', 'pending', 'active', 'failed'));

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS invoice_terms_days INTEGER NOT NULL DEFAULT 14;

-- Tracks how many clean, fully-paid bookings a venue has completed. Used to
-- graduate new venues off manual card holds onto capture-at-post.
ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS clean_paid_bookings INTEGER NOT NULL DEFAULT 0;

-- 2. Allow an "authorized" booking payment status (card hold, pre-capture) -----

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_payment_status_check;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_status_check
  CHECK (payment_status IN (
    'unpaid',
    'authorized',   -- Card hold placed, funds authorized but not yet captured
    'partial',
    'paid',
    'released',
    'refunded'
  ));

-- 3. Platform invoices (weekly invoice + Direct Debit) -------------------------

CREATE TABLE IF NOT EXISTS public.platform_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id UUID NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  subtotal INTEGER NOT NULL DEFAULT 0,      -- pence
  total INTEGER NOT NULL DEFAULT 0,         -- pence
  currency TEXT NOT NULL DEFAULT 'gbp',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'paid', 'overdue', 'void')),
  due_date DATE,
  line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  stripe_invoice_id TEXT,
  stripe_payment_intent_id TEXT,
  sent_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_invoices_venue
  ON public.platform_invoices (venue_id);
CREATE INDEX IF NOT EXISTS idx_platform_invoices_status
  ON public.platform_invoices (status);

-- Link a shift_payment to the platform invoice that billed the venue for it, so
-- the weekly payout batch can release guard pay only after the invoice is paid.
ALTER TABLE public.shift_payments
  ADD COLUMN IF NOT EXISTS platform_invoice_id UUID
    REFERENCES public.platform_invoices(id) ON DELETE SET NULL;

-- 4. RLS ----------------------------------------------------------------------

ALTER TABLE public.platform_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Venues read own platform invoices" ON public.platform_invoices;
CREATE POLICY "Venues read own platform invoices"
  ON public.platform_invoices
  FOR SELECT
  USING (
    venue_id IN (
      SELECT id FROM public.venues WHERE user_id = auth.uid()
    )
  );

-- Writes are performed by the service role (cron / API), which bypasses RLS.
