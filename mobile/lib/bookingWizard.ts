/** Shared helpers for multi-step booking / post-job wizards on mobile. */

export const MAX_BOOKING_DAYS = 31;

export const ATTIRE_NONE = "";
export const ATTIRE_CUSTOM = "__custom__";

export const ATTIRE_OPTIONS = [
  { id: "smart_black", label: "Smart black uniform", note: "Black shirt/trousers, polished footwear, SIA displayed." },
  { id: "formal_suit", label: "Formal suit", note: "Suit and tie or business formal presentation." },
  { id: "venue_uniform", label: "Venue branded uniform", note: "Use venue-issued branded kit." },
  { id: "hi_vis", label: "Hi-vis / stewarding", note: "High-visibility jacket/vest for crowd control areas." },
  { id: "tactical_ppe", label: "Tactical / PPE", note: "Boots, utility belt, and role-appropriate PPE." },
  { id: "smart_casual", label: "Smart casual", note: "Clean smart-casual attire per venue policy." },
] as const;

export function resolveAttireLabel(attireId: string, customAttire: string): string {
  if (attireId === ATTIRE_CUSTOM) return customAttire.trim();
  if (!attireId) return "";
  return ATTIRE_OPTIONS.find((a) => a.id === attireId)?.label || "";
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function eachLocalDate(start: Date, end: Date): Date[] {
  const dates: Date[] = [];
  const cur = startOfDay(start);
  const last = startOfDay(end);
  if (last < cur) last.setTime(cur.getTime());
  while (cur <= last && dates.length < MAX_BOOKING_DAYS) {
    dates.push(new Date(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

export function formatDateRange(start: Date, end: Date): string {
  const dates = eachLocalDate(start, end);
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  if (dates.length <= 1) {
    return start.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  }
  return `${fmt(dates[0])} – ${fmt(dates[dates.length - 1])} (${dates.length} days)`;
}

export function buildRotaLines(dates: Date[], startTime: Date, endTime: Date, hoursPerDay: number) {
  if (!dates.length || hoursPerDay <= 0) return [];
  const fmtTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const slot = `${fmtTime(startTime)}–${fmtTime(endTime)}`;
  return dates.map((day) => ({
    key: toISODate(day),
    label: `${day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · ${slot} (${hoursPerDay.toFixed(1)} hrs)`,
  }));
}

/** Minutes since local midnight for a Date (ignores calendar day). */
export function minutesSinceMidnight(d: Date): number {
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

/**
 * Daily shift length in hours from clock times only.
 * Overnight shifts (e.g. 22:00→06:00) wrap by +24h.
 * Ignores the calendar date on the Date objects — iOS time pickers often leave
 * mismatched days on From/Until, which previously produced nonsense like 28h
 * for a 4h same-day slot.
 */
export function shiftHours(startTime: Date, endTime: Date): number {
  let hours = (minutesSinceMidnight(endTime) - minutesSinceMidnight(startTime)) / 60;
  if (hours <= 0) hours += 24;
  return hours;
}

/** Keep only the clock time on a fixed reference day (avoids picker date drift). */
export function withClockTime(source: Date): Date {
  return new Date(2000, 0, 1, source.getHours(), source.getMinutes(), source.getSeconds(), 0);
}

export type RoleSelection = { roleId: string; count: number | ""; rate: number | "" };

export function qty(n: number | ""): number {
  return n === "" ? 0 : Number(n) || 0;
}
