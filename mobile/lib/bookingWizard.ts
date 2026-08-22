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

export function shiftHours(startTime: Date, endTime: Date): number {
  let hours = (endTime.getTime() - startTime.getTime()) / 3_600_000;
  if (hours <= 0) hours += 24;
  return hours;
}

export type RoleSelection = { roleId: string; count: number | ""; rate: number | "" };

export function qty(n: number | ""): number {
  return n === "" ? 0 : Number(n) || 0;
}
