-- 0099 — Persist signup fields that were previously collected but dropped.
--
-- Venues collect a Companies House number during signup but had nowhere to
-- store it (agencies already use `registration_number`). Add a matching column
-- so the venue wizard can persist it.

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS companies_house_number text NULL;

COMMENT ON COLUMN public.venues.companies_house_number
  IS 'Companies House registration number captured at venue signup.';
