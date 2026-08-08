-- SOS alerts: agencies could only see alerts for shifts carrying their
-- agency_id. Job-board shifts posted by an agency don't set shifts.agency_id
-- (ownership lives on bookings.agency_id), so those alerts were invisible to
-- the agency that posted the job. Extend read to booking-level ownership and
-- let agencies resolve alerts on their own operations.

DROP POLICY IF EXISTS "SOS agency read" ON public.sos_alerts;
CREATE POLICY "SOS agency read" ON public.sos_alerts
  FOR SELECT TO authenticated
  USING (
    shift_id IN (
      SELECT s.id FROM public.shifts s
      JOIN public.agencies a ON a.id = s.agency_id
      WHERE a.user_id = auth.uid()
    )
    OR booking_id IN (
      SELECT b.id FROM public.bookings b
      JOIN public.agencies a ON a.id = b.agency_id
      WHERE a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "SOS agency update" ON public.sos_alerts;
CREATE POLICY "SOS agency update" ON public.sos_alerts
  FOR UPDATE TO authenticated
  USING (
    shift_id IN (
      SELECT s.id FROM public.shifts s
      JOIN public.agencies a ON a.id = s.agency_id
      WHERE a.user_id = auth.uid()
    )
    OR booking_id IN (
      SELECT b.id FROM public.bookings b
      JOIN public.agencies a ON a.id = b.agency_id
      WHERE a.user_id = auth.uid()
    )
  );
