-- Agency signup asks which security services the agency provides and treats the
-- answer as required, but there was nowhere to put it: the insert named a
-- `services` column that never existed, which failed the whole row and left new
-- mobile signups with an authenticated user and no agency record.
--
-- Values come from the signup form: door_supervision, event_security,
-- corporate_security, retail_security, close_protection, cctv_monitoring,
-- mobile_patrol, manned_guarding.

-- `service_areas` has the same problem on the profile edit screen: the field is
-- offered, typed into, and saved to a column that was never created.

ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS services text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS service_areas text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.agencies.services IS
  'Security services the agency offers, captured at signup.';

COMMENT ON COLUMN public.agencies.service_areas IS
  'Towns and cities the agency covers, edited from the profile screen.';
