/** Minimum remaining time before we offer "find cover" (agency prompt). */
export const MIN_REMAINING_MINUTES_FOR_COVER = Number(
  process.env.COVER_MIN_REMAINING_MINUTES ?? 60,
);

/** Guards can claim urgent in-progress cover down to this many minutes left. */
export const MIN_REMAINING_MINUTES_TO_CLAIM_URGENT = Number(
  process.env.COVER_MIN_CLAIM_MINUTES ?? 15,
);

export type MarketplaceShift = {
  status: string;
  personnel_id: string | null;
  scheduled_start: string;
  scheduled_end: string;
  is_urgent?: boolean | null;
  dispatcher_status?: string | null;
  cover_search_wave?: number | null;
};

export function remainingMinutes(
  scheduledEnd: string,
  nowMs: number = Date.now(),
): number {
  return Math.round((new Date(scheduledEnd).getTime() - nowMs) / 60_000);
}

export function hasShiftStarted(
  scheduledStart: string,
  nowMs: number = Date.now(),
): boolean {
  return nowMs >= new Date(scheduledStart).getTime();
}

export function isShiftInProgress(
  shift: Pick<MarketplaceShift, "scheduled_start" | "scheduled_end">,
  nowMs: number = Date.now(),
): boolean {
  return (
    hasShiftStarted(shift.scheduled_start, nowMs) &&
    remainingMinutes(shift.scheduled_end, nowMs) > 0
  );
}

export function isActiveUrgentCover(
  shift: MarketplaceShift,
  nowMs: number = Date.now(),
): boolean {
  if (shift.personnel_id) return false;
  if (shift.status !== "pending") return false;
  if (!shift.is_urgent) return false;
  if (shift.dispatcher_status !== "searching") return false;
  if ((shift.cover_search_wave ?? 0) < 1) return false;
  return (
    remainingMinutes(shift.scheduled_end, nowMs) >=
    MIN_REMAINING_MINUTES_TO_CLAIM_URGENT
  );
}

export function isClaimableOnMarketplace(
  shift: MarketplaceShift,
  opts?: {
    bookingStatus?: string | null;
    selfManaged?: boolean;
    nowMs?: number;
  },
): boolean {
  const nowMs = opts?.nowMs ?? Date.now();

  if (shift.personnel_id) return false;
  if (shift.status === "cancelled" || shift.status === "checked_out") {
    return false;
  }
  if (opts?.bookingStatus === "cancelled") return false;
  if (opts?.selfManaged) return false;
  if (remainingMinutes(shift.scheduled_end, nowMs) <= 0) return false;

  if (isActiveUrgentCover(shift, nowMs)) return true;

  if (shift.status !== "pending") return false;
  if (hasShiftStarted(shift.scheduled_start, nowMs)) return false;

  return true;
}

/**
 * A booking that needs 18 guards is stored as 18 separate `shifts` rows, so a
 * raw feed shows the same job 18 times. Everything below collapses those rows
 * back into one listing per job.
 */
export type GroupableShift = {
  id: string;
  booking_id: string;
  role: string;
  scheduled_start: string;
  scheduled_end: string;
};

export type GroupedShift<T> = T & {
  /** How many identical open slots this one listing stands for. */
  positions: number;
  /** Every slot behind the listing, so a lost race can retry the next one. */
  shift_ids: string[];
};

/**
 * Slots only merge when the role and the hours match too — a booking can ask
 * for the same role across a day and a night shift, and those are two jobs.
 */
export function openShiftGroupKey(shift: GroupableShift): string {
  return [
    shift.booking_id,
    shift.role,
    shift.scheduled_start,
    shift.scheduled_end,
  ].join("|");
}

export function groupOpenShifts<T extends GroupableShift>(
  shifts: T[],
): GroupedShift<T>[] {
  const groups = new Map<string, GroupedShift<T>>();

  for (const shift of shifts) {
    const key = openShiftGroupKey(shift);
    const existing = groups.get(key);
    if (existing) {
      existing.positions += 1;
      existing.shift_ids.push(shift.id);
      continue;
    }
    groups.set(key, { ...shift, positions: 1, shift_ids: [shift.id] });
  }

  return [...groups.values()];
}

/**
 * A guard works one slot per booking *per day*. After they claim Friday, hide
 * only Friday's remaining parallel positions — Saturday+ of the same event stay
 * visible. `held` is booking_id + London YYYY-MM-DD keys.
 */
export function excludeBookingsGuardHolds<
  T extends { booking_id: string; scheduled_start: string },
>(
  shifts: T[],
  heldBookingDays: Iterable<string>,
): T[] {
  const held =
    heldBookingDays instanceof Set
      ? heldBookingDays
      : new Set(heldBookingDays);
  return shifts.filter((shift) => {
    const day = londonDateKey(shift.scheduled_start);
    return !held.has(`${shift.booking_id}|${day}`);
  });
}

/** YYYY-MM-DD in Europe/London — must match bookingSlotGuard / DB index. */
export function londonDateKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function bookingDayHoldKey(bookingId: string, scheduledStart: string): string {
  return `${bookingId}|${londonDateKey(scheduledStart)}`;
}

export function coverEligibleRemainingMinutes(
  scheduledEnd: string,
  nowMs: number = Date.now(),
): number {
  return remainingMinutes(scheduledEnd, nowMs);
}

export function canAgencyOfferCover(
  scheduledEnd: string,
  nowMs: number = Date.now(),
  force?: boolean,
): boolean {
  if (force) return remainingMinutes(scheduledEnd, nowMs) > 0;
  return (
    remainingMinutes(scheduledEnd, nowMs) >= MIN_REMAINING_MINUTES_FOR_COVER
  );
}
