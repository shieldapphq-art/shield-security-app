-- Agencies had no SELECT on incidents or post_shift_summaries, so the agency
-- incidents screen rendered empty no matter how much their staff reported.
-- Scope both to shifts the agency owns, mirroring the GPS log policy in 0073.
--
-- Ownership is deliberately shift-based rather than staff-based: a guard can
-- work for more than one agency, and an agency should only see what happened
-- on its own jobs.

CREATE OR REPLACE FUNCTION public.get_my_agency_shift_ids()
RETURNS SETOF UUID AS $$
  SELECT s.id FROM public.shifts s
  INNER JOIN public.agencies a ON a.id = s.agency_id AND a.user_id = auth.uid()
  UNION
  SELECT s.id FROM public.shifts s
  INNER JOIN public.bookings b ON b.id = s.booking_id
  INNER JOIN public.agencies a ON a.id = b.agency_id AND a.user_id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_my_agency_shift_ids() TO authenticated;

DROP POLICY IF EXISTS "Incidents select agency" ON public.incidents;
DROP POLICY IF EXISTS "Incidents update agency" ON public.incidents;
DROP POLICY IF EXISTS "Summaries select agency" ON public.post_shift_summaries;

CREATE POLICY "Incidents select agency" ON public.incidents FOR SELECT
  TO authenticated
  USING (shift_id IN (SELECT public.get_my_agency_shift_ids()));

-- Lets an agency acknowledge an incident it is responsible for.
CREATE POLICY "Incidents update agency" ON public.incidents FOR UPDATE
  TO authenticated
  USING (shift_id IN (SELECT public.get_my_agency_shift_ids()))
  WITH CHECK (shift_id IN (SELECT public.get_my_agency_shift_ids()));

CREATE POLICY "Summaries select agency" ON public.post_shift_summaries FOR SELECT
  TO authenticated
  USING (shift_id IN (SELECT public.get_my_agency_shift_ids()));
