import type { AgencyNotification } from "./queries";

export type AttentionAudience = "agency" | "venue";

export function notificationPriority(n: AgencyNotification): number {
  const kind = String(n.data?.type ?? "");
  if (kind === "sos") return 100;
  if (kind === "zone_breach") return 80;
  if (kind === "venue_selfie_checkin_review") return 75;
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

/**
 * Expo Router path for a notification tap, or null if no navigation.
 *
 * Agency and venue share the same notification rows; the destination has to
 * match who is holding the phone (Live tab vs booking manage, etc.).
 */
export function notificationRoute(
  n: AgencyNotification,
  audience: AttentionAudience = "agency",
): string | null {
  const action = String(n.data?.type ?? n.data?.action ?? "");
  const bookingId = n.data?.booking_id ? String(n.data.booking_id) : null;
  const sosId = n.data?.sos_id ? String(n.data.sos_id) : null;

  if (audience === "venue") {
    // Venues get a focused SOS response screen (map + call + resolve) for panic
    // alerts on their own sites. Selfie check-in review + attendance confirm
    // land on Live tonight where Confirm/Reject (and Approve Hours) live.
    const type = String(n.data?.type ?? "");
    const act = String(n.data?.action ?? "");
    if ((type === "sos" || action === "sos") && sosId) return `/venue/sos/${sosId}`;
    if (
      type === "sos" ||
      action === "sos" ||
      type === "zone_breach" ||
      action === "zone_breach" ||
      type === "venue_selfie_checkin_review" ||
      type === "venue_attendance_confirmation" ||
      act === "open_live_checkin" ||
      action === "open_live_checkin" ||
      action === "venue_attendance_confirmation"
    ) {
      return "/(venue)/live";
    }
    if (bookingId) return `/booking-manage?id=${bookingId}`;
    if (sosId) return `/venue/sos/${sosId}`;
    return null;
  }

  if (
    action === "sos" ||
    action === "zone_breach" ||
    action === "open_live_checkin" ||
    action === "venue_attendance_confirmation"
  ) {
    if (action === "sos" && sosId) return `/agency/sos/${sosId}`;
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
