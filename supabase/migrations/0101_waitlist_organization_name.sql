-- 0101_waitlist_organization_name.sql
-- Business waitlist (venue/agency) captures the company name so ops can follow up.

ALTER TABLE public.waitlist_leads
  ADD COLUMN IF NOT EXISTS organization_name TEXT
  CHECK (organization_name IS NULL OR char_length(organization_name) BETWEEN 1 AND 160);

COMMENT ON COLUMN public.waitlist_leads.organization_name IS
  'Venue or agency trading name. Required for venue/agency segments; null for guards.';
