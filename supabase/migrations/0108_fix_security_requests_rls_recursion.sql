-- 0108_fix_security_requests_rls_recursion.sql
-- Idempotent fix for DBs that already applied the recursive 0107 policy.
-- Safe to re-run.

CREATE OR REPLACE FUNCTION public.get_my_agency_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id
  FROM public.agencies a
  WHERE a.user_id = auth.uid()
     OR a.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.security_request_ids_for_my_venues()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT sr.id
  FROM public.security_requests sr
  WHERE sr.venue_id IN (
    SELECT v.id FROM public.venues v
    WHERE v.user_id = auth.uid()
       OR v.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.security_request_ids_i_bid_on()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rb.request_id
  FROM public.request_bids rb
  WHERE rb.agency_id IN (SELECT public.get_my_agency_ids());
$$;

GRANT EXECUTE ON FUNCTION public.get_my_agency_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.security_request_ids_for_my_venues() TO authenticated;
GRANT EXECUTE ON FUNCTION public.security_request_ids_i_bid_on() TO authenticated;

DROP POLICY IF EXISTS "Agencies can view open security requests" ON public.security_requests;
DROP POLICY IF EXISTS "Agencies can view open requests" ON public.security_requests;
DROP POLICY IF EXISTS "security_requests_agency_select" ON public.security_requests;

CREATE POLICY "security_requests_agency_select" ON public.security_requests
  FOR SELECT TO authenticated
  USING (
    status = 'open'
    OR awarded_agency_id IN (SELECT public.get_my_agency_ids())
    OR id IN (SELECT public.security_request_ids_i_bid_on())
  );

DROP POLICY IF EXISTS "Venues can view bids on own requests" ON public.request_bids;
CREATE POLICY "Venues can view bids on own requests" ON public.request_bids
  FOR SELECT TO authenticated
  USING (request_id IN (SELECT public.security_request_ids_for_my_venues()));

DROP POLICY IF EXISTS "Venues can update bid status when awarding" ON public.request_bids;
CREATE POLICY "Venues can update bid status when awarding" ON public.request_bids
  FOR UPDATE TO authenticated
  USING (request_id IN (SELECT public.security_request_ids_for_my_venues()))
  WITH CHECK (request_id IN (SELECT public.security_request_ids_for_my_venues()));
