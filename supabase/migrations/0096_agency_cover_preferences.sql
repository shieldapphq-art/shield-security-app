-- 0096_agency_cover_preferences.sql
-- Venues already have is_rural / is_critical for cover sourcing thresholds.
-- Agency-posted jobs (agency_id, no venue_id) were skipped by the ETA cron
-- entirely. Mirror the same preferences on agencies so operators can tune
-- rural distance multipliers and critical early-escalation for their sites.

ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS is_rural    boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_critical boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.agencies.is_rural IS
  'Same meaning as venues.is_rural: multiplies travel-risk distance thresholds. Used for agency-posted bookings.';
COMMENT ON COLUMN public.agencies.is_critical IS
  'Same meaning as venues.is_critical: cover sourcing fires earlier (R5/R6). Used for agency-posted bookings.';

-- Let agencies read cover-wave audit rows for their own bookings (venues already can).
DROP POLICY IF EXISTS "Agency can read cover waves for own bookings" ON public.shift_cover_waves;
CREATE POLICY "Agency can read cover waves for own bookings"
  ON public.shift_cover_waves FOR SELECT
  TO authenticated
  USING (
    shift_id IN (
      SELECT s.id FROM public.shifts s
      JOIN public.bookings b ON b.id = s.booking_id
      WHERE b.agency_id = public.get_my_agency_id()
    )
  );
