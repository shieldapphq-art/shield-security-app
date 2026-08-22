import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Parallel headcount on one day shares a booking_id (18 guards = 18 rows).
 * Multi-day events also share a booking_id (one row set per day). A guard may
 * only hold one live slot on the *same London calendar day* of a booking —
 * other days of that event stay claimable. The DB index
 * `shifts_one_slot_per_guard_per_booking_day` backs this up.
 */
export const ALREADY_ON_BOOKING_MESSAGE =
  "You're already on this job for that day. You can still claim other days of the same event if they don't clash.";

export const SHIFT_TIME_CLASH_MESSAGE =
  "You already have another shift that overlaps this time. Pick a day that doesn't clash.";

/** YYYY-MM-DD in Europe/London for a shift start (matches the unique index). */
export function londonShiftDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

const LIVE_STATUSES = ["pending", "accepted", "checked_in"] as const;

/**
 * Returns a live slot the guard already holds on this booking *on the same
 * London day* as `scheduledStart`, or null when that day is still open to them.
 */
export async function findGuardSlotOnBooking(
  supabase: SupabaseClient,
  bookingId: string,
  personnelId: string,
  scheduledStart: string,
): Promise<string | null> {
  const targetDay = londonShiftDate(scheduledStart);

  const { data } = await supabase
    .from("shifts")
    .select("id, scheduled_start")
    .eq("booking_id", bookingId)
    .eq("personnel_id", personnelId)
    .in("status", [...LIVE_STATUSES]);

  const rows = (data ?? []) as { id: string; scheduled_start: string }[];
  const match = rows.find((row) => londonShiftDate(row.scheduled_start) === targetDay);
  return match?.id ?? null;
}

/**
 * Any live shift (any booking) whose window overlaps the target — so a guard
 * cannot stack clashing jobs across different events.
 */
export async function findOverlappingLiveShift(
  supabase: SupabaseClient,
  personnelId: string,
  scheduledStart: string,
  scheduledEnd: string,
  excludeShiftId?: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("shifts")
    .select("id, scheduled_start, scheduled_end")
    .eq("personnel_id", personnelId)
    .in("status", [...LIVE_STATUSES])
    .lt("scheduled_start", scheduledEnd)
    .gt("scheduled_end", scheduledStart);

  const rows = (data ?? []) as {
    id: string;
    scheduled_start: string;
    scheduled_end: string;
  }[];

  const clash = rows.find((row) => row.id !== excludeShiftId);
  return clash?.id ?? null;
}
