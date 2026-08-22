-- 0083_agency_quotes_and_invoices.sql
-- The quote builder and invoice generator previously kept everything in
-- localStorage, so quotes and invoices were per-browser, invisible to
-- colleagues, and lost with the cache. These tables give both a server-side
-- home scoped to the owning agency.
--
-- Line items are JSONB rather than child tables: they are always read and
-- written as a whole document with their parent, and are never queried
-- independently.

CREATE TABLE IF NOT EXISTS public.agency_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  quote_number TEXT NOT NULL,
  client_name TEXT NOT NULL DEFAULT '',
  client_email TEXT NOT NULL DEFAULT '',
  client_reference TEXT NOT NULL DEFAULT '',
  client_address TEXT NOT NULL DEFAULT '',
  event_name TEXT NOT NULL DEFAULT '',
  event_date DATE,
  event_location TEXT NOT NULL DEFAULT '',
  line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  valid_until DATE,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'accepted', 'rejected', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (agency_id, quote_number)
);

CREATE INDEX IF NOT EXISTS idx_agency_quotes_agency
ON public.agency_quotes(agency_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agency_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id UUID NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  quote_id UUID REFERENCES public.agency_quotes(id) ON DELETE SET NULL,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL DEFAULT '',
  client_email TEXT NOT NULL DEFAULT '',
  client_address TEXT NOT NULL DEFAULT '',
  client_reference TEXT NOT NULL DEFAULT '',
  line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0,
  vat_rate NUMERIC(5, 2) NOT NULL DEFAULT 20,
  vat NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'paid', 'overdue')),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'shifts', 'quote')),
  issue_date DATE,
  due_date DATE,
  paid_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (agency_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_agency_invoices_agency
ON public.agency_invoices(agency_id, issue_date DESC);

ALTER TABLE public.agency_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Quotes owned by agency" ON public.agency_quotes;
DROP POLICY IF EXISTS "Quotes admin" ON public.agency_quotes;
DROP POLICY IF EXISTS "Invoices owned by agency" ON public.agency_invoices;
DROP POLICY IF EXISTS "Invoices admin" ON public.agency_invoices;

CREATE POLICY "Quotes owned by agency" ON public.agency_quotes FOR ALL
  TO authenticated
  USING (agency_id = public.get_my_agency_id())
  WITH CHECK (agency_id = public.get_my_agency_id());

CREATE POLICY "Quotes admin" ON public.agency_quotes FOR ALL
  USING (public.is_admin());

CREATE POLICY "Invoices owned by agency" ON public.agency_invoices FOR ALL
  TO authenticated
  USING (agency_id = public.get_my_agency_id())
  WITH CHECK (agency_id = public.get_my_agency_id());

CREATE POLICY "Invoices admin" ON public.agency_invoices FOR ALL
  USING (public.is_admin());

COMMENT ON TABLE public.agency_quotes IS 'Client quotations raised by an agency';
COMMENT ON TABLE public.agency_invoices IS 'Client invoices raised by an agency';
