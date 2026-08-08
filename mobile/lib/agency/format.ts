/** Shared display helpers for the agency mobile screens. */

import { colors } from "../../theme";

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso);
  }
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(value);
  }
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return String(iso);
  }
}

/** GBP from a pounds figure (rates are stored in pounds on shifts/bookings). */
export function formatGBP(pounds: number | null | undefined): string {
  const n = Number(pounds ?? 0);
  return `£${n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/** Friendly label + colour for a shift status, matching the web wording. */
export function shiftStatusMeta(status: string): { label: string; color: string; bg: string } {
  switch (status) {
    case "checked_in":
      return { label: "On site", color: colors.success, bg: colors.successSoft };
    case "checked_out":
      return { label: "Completed", color: colors.textSecondary, bg: colors.surface };
    case "accepted":
      return { label: "Confirmed", color: colors.accent, bg: colors.accentSoft };
    case "offered":
      return { label: "Offered", color: colors.warning, bg: colors.warningSoft };
    case "pending":
      return { label: "Unfilled", color: colors.warning, bg: colors.warningSoft };
    case "cancelled":
      return { label: "Cancelled", color: colors.error, bg: colors.errorSoft };
    case "no_show":
      return { label: "No show", color: colors.error, bg: colors.errorSoft };
    default:
      return { label: status, color: colors.textMuted, bg: colors.surface };
  }
}

export function bookingStatusMeta(status: string): { label: string; color: string; bg: string } {
  switch (status) {
    case "completed":
      return { label: "Completed", color: colors.textSecondary, bg: colors.surface };
    case "in_progress":
      return { label: "Live", color: colors.success, bg: colors.successSoft };
    case "confirmed":
      return { label: "Confirmed", color: colors.accent, bg: colors.accentSoft };
    case "pending":
      return { label: "Pending", color: colors.warning, bg: colors.warningSoft };
    case "cancelled":
      return { label: "Cancelled", color: colors.error, bg: colors.errorSoft };
    default:
      return { label: status, color: colors.textMuted, bg: colors.surface };
  }
}

/** True when a shift's window overlaps "now" — i.e. it should be live. */
export function isShiftLiveNow(start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const now = Date.now();
  return now >= new Date(start).getTime() && now <= new Date(end).getTime();
}
