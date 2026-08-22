import type { AgencyNotification } from "./queries";

export function notificationPriority(n: AgencyNotification): number {
  const kind = String(n.data?.type ?? "");
  if (kind === "sos") return 100;
  if (kind === "zone_breach") return 80;
  if (n.title?.toLowerCase().includes("cover")) return 70;
  if (kind === "venue_attendance_confirmation") return 50;
  if (n.title?.toLowerCase().includes("dispute")) return 40;
  return 10;
}

export function isSosNotification(n: AgencyNotification): boolean {
  return String(n.data?.type ?? "") === "sos";
}

export function isZoneBreachNotification(n: AgencyNotification): boolean {
  return String(n.data?.type ?? "") === "zone_breach";
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Expo Router path for a notification tap, or null if no navigation. */
export function notificationRoute(n: AgencyNotification): string | null {
  const action = String(n.data?.type ?? n.data?.action ?? "");
  const bookingId = n.data?.booking_id ? String(n.data.booking_id) : null;
  if (
    action === "sos" ||
    action === "zone_breach" ||
    action === "open_live_checkin" ||
    action === "venue_attendance_confirmation"
  ) {
    return "/(agency)/live";
  }
  if (bookingId) return `/agency/booking/${bookingId}`;
  return null;
}

export function sortNotifications(items: AgencyNotification[]): AgencyNotification[] {
  return items.slice().sort((a, b) => {
    const aRead = Boolean(a.is_read);
    const bRead = Boolean(b.is_read);
    if (aRead !== bRead) return aRead ? 1 : -1;
    const p = notificationPriority(b) - notificationPriority(a);
    if (p !== 0) return p;
    return new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime();
  });
}

export const TYPE_ICON: Record<string, string> = {
  shift: "🛡️",
  payment: "💷",
  message: "💬",
  booking: "📅",
  verification: "✅",
  system: "🔔",
};
