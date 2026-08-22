-- 0097_one_slot_per_guard_per_booking_day.sql
-- Multi-day bookings share one booking_id with a shift row per day. The old
-- unique index treated claiming Friday as "already on this job" for Saturday.
-- Scope the rule to the London calendar day of scheduled_start so:
--   • same day, parallel headcount slots → still one guard per position
--   • different days of the same event → guard can claim each day separately

-- 1. Release duplicate live slots on the SAME London day (keep most progressed).
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY
        booking_id,
        personnel_id,
        ((scheduled_start AT TIME ZONE 'Europe/London')::date)
      ORDER BY
        CASE status
          WHEN 'checked_in' THEN 0
          WHEN 'accepted' THEN 1
          ELSE 2
        END,
        accepted_at NULLS LAST,
        created_at
    ) AS slot_rank
  FROM public.shifts
  WHERE personnel_id IS NOT NULL
    AND status IN ('pending', 'accepted', 'checked_in')
)
UPDATE public.shifts s
SET
  personnel_id = NULL,
  status = 'pending',
  accepted_at = NULL,
  updated_at = NOW()
FROM ranked r
WHERE s.id = r.id
  AND r.slot_rank > 1
  AND s.status IN ('pending', 'accepted');

-- 2. Swap the unique index for a day-scoped one.
DROP INDEX IF EXISTS public.shifts_one_slot_per_guard_per_booking;

CREATE UNIQUE INDEX IF NOT EXISTS shifts_one_slot_per_guard_per_booking_day
  ON public.shifts (
    booking_id,
    personnel_id,
    ((scheduled_start AT TIME ZONE 'Europe/London')::date)
  )
  WHERE personnel_id IS NOT NULL
    AND status IN ('pending', 'accepted', 'checked_in');

COMMENT ON INDEX public.shifts_one_slot_per_guard_per_booking_day IS
  'One live position per guard per booking per London calendar day. Multi-day events allow the same guard on different days; same-day parallel slots do not.';

-- 3. Claim RPC: same-day duplicate + time clash (any booking), then claim.
CREATE OR REPLACE FUNCTION public.claim_shift(
  p_shift_id UUID,
  p_personnel_id UUID
) RETURNS JSONB AS $$
DECLARE
  v_current_personnel_id UUID;
  v_booking_id UUID;
  v_scheduled_start TIMESTAMPTZ;
  v_scheduled_end TIMESTAMPTZ;
  v_target_day DATE;
  v_held_id UUID;
  v_clash_id UUID;
BEGIN
  SELECT personnel_id, booking_id, scheduled_start, scheduled_end
  INTO v_current_personnel_id, v_booking_id, v_scheduled_start, v_scheduled_end
  FROM public.shifts
  WHERE id = p_shift_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NOT_FOUND',
      'message', 'Shift not found.'
    );
  END IF;

  IF v_current_personnel_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ALREADY_CLAIMED',
      'message', 'Sorry, this shift was just claimed by someone else!'
    );
  END IF;

  v_target_day := (v_scheduled_start AT TIME ZONE 'Europe/London')::date;

  SELECT id INTO v_held_id
  FROM public.shifts
  WHERE booking_id = v_booking_id
    AND personnel_id = p_personnel_id
    AND status IN ('pending', 'accepted', 'checked_in')
    AND ((scheduled_start AT TIME ZONE 'Europe/London')::date) = v_target_day
  LIMIT 1;

  IF v_held_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ALREADY_ON_BOOKING',
      'message', 'You''re already on this job for that day. You can still claim other days of the same event if they don''t clash.',
      'shift_id', v_held_id
    );
  END IF;

  SELECT id INTO v_clash_id
  FROM public.shifts
  WHERE personnel_id = p_personnel_id
    AND status IN ('pending', 'accepted', 'checked_in')
    AND scheduled_start < v_scheduled_end
    AND scheduled_end > v_scheduled_start
  LIMIT 1;

  IF v_clash_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHIFT_TIME_CLASH',
      'message', 'You already have another shift that overlaps this time. Pick a day that doesn''t clash.',
      'shift_id', v_clash_id
    );
  END IF;

  UPDATE public.shifts
  SET
    personnel_id = p_personnel_id,
    status = 'accepted',
    accepted_at = NOW()
  WHERE id = p_shift_id;

  UPDATE public.bookings
  SET status = 'confirmed'
  WHERE id = v_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Shift claimed successfully!',
    'booking_id', v_booking_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.claim_shift(UUID, UUID) IS
  'Atomically claim a shift. Allows multi-day claims on the same booking; blocks same-day duplicates and overlapping times.';
