-- Two functions the app calls over RPC do not exist in the database, and both
-- failures are silent: PostgREST returns an error the callers log but never act
-- on, so the surrounding operation reports success.
--
--   transfer_pending_to_available  guard wallets never move pending -> available,
--                                  so a guard sees no balance even though the
--                                  Stripe transfer to their account succeeded
--   update_agency_staff_count      agencies.total_staff never changes
--
-- transfer_pending_to_available was in fact written, in
-- 20240205_create_shift_payments.sql. That file aborted partway: the policy
-- "Agencies can view their staff payments" filters on agencies.owner_id, and
-- that column is named user_id. Migrations here are applied by hand, so the
-- statements after the failure were simply never run — the function, plus
-- personnel.agency_commission_rate and agencies.commission_rate. The tables
-- declared earlier in the same file exist, which is why the gap went unnoticed.
--
-- The two orphaned commission columns are deliberately NOT recreated here.
-- Payout code now reads agency_staff.commission_rate and falls back to
-- agencies.default_commission_rate; reintroducing a second, differently-scaled
-- commission column is what allowed a rate to be read as a fraction when it was
-- stored as a whole percentage.

-- Guard payouts move money, so the definition is stricter than the original:
-- it upserts rather than updates. The original bare UPDATE matched zero rows for
-- any guard without a wallet yet, reporting success while crediting nothing.
CREATE OR REPLACE FUNCTION public.transfer_pending_to_available(
  p_user_id UUID,
  p_amount INTEGER
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'transfer_pending_to_available: p_user_id is required';
  END IF;

  -- A non-positive credit means the caller computed a bad payout. Failing loudly
  -- is the point: this is the class of bug the function was hiding.
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION
      'transfer_pending_to_available: p_amount must be positive (got %)', p_amount;
  END IF;

  INSERT INTO public.wallets AS w (
    user_id, available_balance, pending_balance, total_earned, updated_at
  )
  VALUES (p_user_id, p_amount, 0, p_amount, NOW())
  ON CONFLICT (user_id) DO UPDATE
    SET available_balance = w.available_balance + p_amount,
        -- Clamped because pending is a projection that drifts; the guard is owed
        -- this money either way, so the credit is never withheld.
        pending_balance   = GREATEST(0, w.pending_balance - p_amount),
        total_earned      = w.total_earned + p_amount,
        updated_at        = NOW();
END;
$$;

-- Only reached from server routes holding the service-role key
-- (api/shifts/confirm and api/cron/auto-confirm-shifts). Left executable by
-- authenticated it would let any signed-in user credit their own wallet.
REVOKE ALL ON FUNCTION public.transfer_pending_to_available(UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.transfer_pending_to_available(UUID, INTEGER) FROM anon;
REVOKE ALL ON FUNCTION public.transfer_pending_to_available(UUID, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_pending_to_available(UUID, INTEGER) TO service_role;

COMMENT ON FUNCTION public.transfer_pending_to_available IS
  'Credits a guard wallet on payout release. Service-role only. Not idempotent — callers must ensure the escrow row is still pending before invoking.';

-- Recomputed from agency_staff rather than incremented, so a call can never
-- leave the count further from the truth than it found it.
CREATE OR REPLACE FUNCTION public.update_agency_staff_count(
  p_agency_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_agency_id IS NULL THEN
    RAISE EXCEPTION 'update_agency_staff_count: p_agency_id is required';
  END IF;

  UPDATE public.agencies a
     SET total_staff = (
           SELECT COUNT(*)
             FROM public.agency_staff s
            WHERE s.agency_id = p_agency_id
              AND s.is_active
         ),
         updated_at = NOW()
   WHERE a.id = p_agency_id;
END;
$$;

-- Called from the browser via useAgency, so authenticated needs execute. Safe to
-- expose: it takes no value from the caller and only ever restates a count that
-- agency_staff already implies.
REVOKE ALL ON FUNCTION public.update_agency_staff_count(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_agency_staff_count(UUID) TO authenticated, service_role;

-- The app calls the function on add but not on remove, so the count would still
-- go stale on the way down. Maintaining it here makes that a property of the
-- table instead of something every caller has to remember.
CREATE OR REPLACE FUNCTION public.sync_agency_staff_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_agency_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_agency_id := OLD.agency_id;
  ELSE
    v_agency_id := NEW.agency_id;
    -- Moving staff between agencies leaves the previous one overcounted.
    IF TG_OP = 'UPDATE' AND OLD.agency_id IS DISTINCT FROM NEW.agency_id THEN
      PERFORM public.update_agency_staff_count(OLD.agency_id);
    END IF;
  END IF;

  PERFORM public.update_agency_staff_count(v_agency_id);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS agency_staff_count_sync ON public.agency_staff;
CREATE TRIGGER agency_staff_count_sync
  AFTER INSERT OR DELETE OR UPDATE OF agency_id, is_active ON public.agency_staff
  FOR EACH ROW EXECUTE FUNCTION public.sync_agency_staff_count();

-- Existing counts were maintained by a function that never ran.
UPDATE public.agencies a
   SET total_staff = (
         SELECT COUNT(*)
           FROM public.agency_staff s
          WHERE s.agency_id = a.id
            AND s.is_active
       )
 WHERE a.total_staff IS DISTINCT FROM (
         SELECT COUNT(*)
           FROM public.agency_staff s
          WHERE s.agency_id = a.id
            AND s.is_active
       );

-- The policy that aborted 20240205, with the correct column. Its absence is
-- fail-closed, so agencies currently cannot see payments for their own staff.
DROP POLICY IF EXISTS "Agencies can view their staff payments" ON public.shift_payments;
CREATE POLICY "Agencies can view their staff payments" ON public.shift_payments
  FOR SELECT USING (
    agency_id IN (SELECT id FROM public.agencies WHERE user_id = auth.uid())
  );

NOTIFY pgrst, 'reload schema';
