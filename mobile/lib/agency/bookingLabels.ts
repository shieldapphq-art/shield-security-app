import { colors } from "../../theme";
import type { AgencyBooking } from "./queries";

/** Staffing-derived label — clearer than raw booking.status for agencies. */
export function staffingStatusMeta(booking: Pick<AgencyBooking, "filledShifts" | "totalShifts" | "status">): {
  label: string;
  color: string;
  bg: string;
} {
  if (booking.status === "completed") {
    return { label: "Completed", color: colors.textSecondary, bg: colors.surface };
  }
  if (booking.status === "cancelled") {
    return { label: "Cancelled", color: colors.error, bg: colors.errorSoft };
  }
  if (booking.totalShifts === 0 || booking.filledShifts === 0) {
    return { label: "Awaiting claims", color: colors.warning, bg: colors.warningSoft };
  }
  if (booking.filledShifts < booking.totalShifts) {
    return { label: "Partially staffed", color: colors.warning, bg: colors.warningSoft };
  }
  return { label: "Fully staffed", color: colors.success, bg: colors.successSoft };
}

export function formatClockRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start && !end) return "";
  const fmt = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    if (!Number.isFinite(h)) return t;
    const d = new Date();
    d.setHours(h, m || 0, 0, 0);
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  };
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return start ? fmt(start) : end ? fmt(end) : "";
}

export type BookingGroup = "today" | "upcoming" | "past";

export function bookingTimeGroup(eventDate: string | null | undefined): BookingGroup {
  if (!eventDate) return "upcoming";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(`${eventDate}T12:00:00`);
  day.setHours(0, 0, 0, 0);
  const diff = day.getTime() - today.getTime();
  if (diff === 0) return "today";
  if (diff > 0) return "upcoming";
  return "past";
}

export const GROUP_LABELS: Record<BookingGroup, string> = {
  today: "Today",
  upcoming: "Upcoming",
  past: "Past",
};

export function groupBookings<T extends { event_date: string | null }>(
  rows: T[],
): { key: BookingGroup; label: string; items: T[] }[] {
  const buckets: Record<BookingGroup, T[]> = { today: [], upcoming: [], past: [] };
  for (const row of rows) buckets[bookingTimeGroup(row.event_date)].push(row);
  return (["today", "upcoming", "past"] as BookingGroup[])
    .filter((k) => buckets[k].length > 0)
    .map((k) => ({ key: k, label: GROUP_LABELS[k], items: buckets[k] }));
}
