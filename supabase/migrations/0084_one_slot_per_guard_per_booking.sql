-- One guard, one position per job.
--
-- A booking that needs 18 guards is stored as 18 `shifts` rows. Those are 18
-- positions for 18 different people, but nothing stopped a single guard from
-- taking more than one of them, and the job board listed every row separately
-- so the same job appeared 18 times. The app now groups the board by booking;
-- this migration stops the double-booking at the source.

-- 1. Release any slot a guard is holding on top of another slot on the same
--    booking. The most progressed slot stays with them and the extras go back
--    on the board, so the position is still fillable rather than lost.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY booking_id, personnel_id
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

-- 2. Enforce it from here on. Only live slots are covered: finished work
--    (`checked_out`, `no_show`) and slots the guard is off (`declined`,
--    `cancelled`) must not block them from being placed again.
CREATE UNIQUE INDEX IF NOT EXISTS shifts_one_slot_per_guard_per_booking
  ON public.shifts (booking_id, personnel_id)
  WHERE personnel_id IS NOT NULL
    AND status IN ('pending', 'accepted', 'checked_in');

COMMENT ON INDEX public.shifts_one_slot_per_guard_per_booking IS
  'A guard can hold only one live position per booking. Claim, offer-accept and agency assignment all check this first and return a friendly 409; the index is the backstop for races.';
