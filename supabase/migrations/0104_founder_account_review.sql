-- 0104_founder_account_review.sql
-- Founder hard-gate: agencies, venues, and personnel need review_status =
-- 'approved' before they can operate. Existing live rows are backfilled to
-- approved so nobody currently using the product gets locked out.
-- Waitlist leads get triage fields for the founder inbox.

-- ── Marketplace account review ──────────────────────────────────────────────

ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS review_notes text;

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS review_notes text;

ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS review_notes text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agencies_review_status_check'
  ) THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_review_status_check
      CHECK (review_status IN ('pending', 'approved', 'rejected', 'flagged'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'venues_review_status_check'
  ) THEN
    ALTER TABLE public.venues
      ADD CONSTRAINT venues_review_status_check
      CHECK (review_status IN ('pending', 'approved', 'rejected', 'flagged'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'personnel_review_status_check'
  ) THEN
    ALTER TABLE public.personnel
      ADD CONSTRAINT personnel_review_status_check
      CHECK (review_status IN ('pending', 'approved', 'rejected', 'flagged'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_agencies_review_status ON public.agencies (review_status);
CREATE INDEX IF NOT EXISTS idx_venues_review_status ON public.venues (review_status);
CREATE INDEX IF NOT EXISTS idx_personnel_review_status ON public.personnel (review_status);

-- One-shot backfill so existing live accounts keep working. Guarded so a
-- re-apply does not approve applicants still waiting in the founder queue.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.agencies WHERE review_notes = 'migration_backfill_0104' LIMIT 1
  ) AND NOT EXISTS (
    SELECT 1 FROM public.venues WHERE review_notes = 'migration_backfill_0104' LIMIT 1
  ) AND NOT EXISTS (
    SELECT 1 FROM public.personnel WHERE review_notes = 'migration_backfill_0104' LIMIT 1
  ) THEN
    UPDATE public.agencies
    SET review_status = 'approved',
        reviewed_at = NOW(),
        review_notes = 'migration_backfill_0104'
    WHERE review_status = 'pending';

    UPDATE public.venues
    SET review_status = 'approved',
        reviewed_at = NOW(),
        review_notes = 'migration_backfill_0104'
    WHERE review_status = 'pending';

    UPDATE public.personnel
    SET review_status = 'approved',
        reviewed_at = NOW(),
        review_notes = 'migration_backfill_0104'
    WHERE review_status = 'pending';
  END IF;
END $$;

COMMENT ON COLUMN public.agencies.review_status IS
  'Founder KYC gate: pending|approved|rejected|flagged. Only approved may operate.';
COMMENT ON COLUMN public.venues.review_status IS
  'Founder KYC gate: pending|approved|rejected|flagged. Only approved may operate.';
COMMENT ON COLUMN public.personnel.review_status IS
  'Founder KYC gate: pending|approved|rejected|flagged. Only approved may operate.';

-- ── Waitlist triage ─────────────────────────────────────────────────────────

ALTER TABLE public.waitlist_leads
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS admin_notes text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'waitlist_leads_status_check'
  ) THEN
    ALTER TABLE public.waitlist_leads
      ADD CONSTRAINT waitlist_leads_status_check
      CHECK (status IN ('new', 'contacted', 'converted', 'dismissed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_waitlist_leads_status_created
  ON public.waitlist_leads (status, created_at DESC);

COMMENT ON COLUMN public.waitlist_leads.status IS
  'Founder inbox triage: new|contacted|converted|dismissed';
