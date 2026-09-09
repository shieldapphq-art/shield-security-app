-- 0100_waitlist_leads.sql
-- Public waitlist capture for the Shield HQ app launch. Two QR destinations
-- (guard + business) collect name/email/phone into this table. Inserts happen
-- server-side via the service role in /api/waitlist, so RLS is enabled with no
-- public policies: the table is never world-readable and can't be inserted into
-- by the anon key directly.

CREATE TABLE IF NOT EXISTS public.waitlist_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  segment TEXT NOT NULL CHECK (segment IN ('guard', 'venue', 'agency')),
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 120),
  email TEXT NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  phone TEXT NOT NULL CHECK (char_length(phone) BETWEEN 5 AND 32),
  source TEXT NOT NULL DEFAULT 'web',
  utm JSONB,
  referrer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Same person may join the guard list and the business list, but only once per
-- segment. Case-insensitive on email so "A@x.com" and "a@x.com" collapse.
CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_leads_email_segment
ON public.waitlist_leads (lower(email), segment);

CREATE INDEX IF NOT EXISTS idx_waitlist_leads_created
ON public.waitlist_leads (created_at DESC);

ALTER TABLE public.waitlist_leads ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.waitlist_leads IS 'App launch waitlist leads (guard + business). Inserted server-side via service role.';
