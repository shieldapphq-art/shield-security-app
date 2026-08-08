/**
 * Agency write paths — thin wrappers over the web app's `/api/agency/*` routes.
 *
 * These operations fan out push notifications, run the cover engine and do
 * ownership checks with the service-role key, so they MUST stay server-side.
 * The mobile client only ever calls them with the signed-in user's bearer
 * token; it never writes to these tables directly. Reads live in `queries.ts`.
 */

import { fetchApi } from "../api";
import { supabase } from "../supabase";
import { useConnectivityStore } from "../../stores/useConnectivityStore";

async function authToken(): Promise<string> {
  if (!supabase) throw new Error("Supabase client unavailable");
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Please log in again.");
  return session.access_token;
}

const REQUEST_TIMEOUT_MS = 15000;

/**
 * Send JSON to an agency API route with the caller's bearer token and a hard
 * timeout so a flaky network never leaves an action button spinning forever.
 * Throws an Error carrying the server's `error` message (and `code`) on non-2xx.
 */
async function sendJson<T = any>(method: "POST" | "PATCH", path: string, body: unknown): Promise<T> {
  const token = await authToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetchApi(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body ?? {}),
      signal: controller.signal,
    });
  } catch (err) {
    useConnectivityStore.getState().markOffline();
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("abort")) {
      throw new Error("The server took too long to respond. Check your connection and try again.");
    }
    throw new Error("Could not reach Shield HQ. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  useConnectivityStore.getState().markOnline();

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error: any = new Error(json?.error || "Something went wrong. Please try again.");
    error.code = json?.code;
    error.status = res.status;
    throw error;
  }
  return json as T;
}

function postJson<T = any>(path: string, body: unknown): Promise<T> {
  return sendJson<T>("POST", path, body);
}

/** GET an agency API route with the caller's bearer token and the same timeout. */
async function getJson<T = any>(path: string): Promise<T> {
  const token = await authToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetchApi(path, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
  } catch {
    useConnectivityStore.getState().markOffline();
    throw new Error("Could not reach Shield HQ. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  useConnectivityStore.getState().markOnline();

  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || "Something went wrong. Please try again.");
  return json as T;
}

// ── SOS ──────────────────────────────────────────────────────────────────────

/** Mark an SOS alert handled. Server authorises venue/agency/guard. */
export function resolveSosAlert(sosId: string) {
  return sendJson<{ success: boolean }>("PATCH", "/api/sos", { id: sosId });
}

// ── Scheduler ────────────────────────────────────────────────────────────────

export type ScheduleShiftInput = {
  event_name: string;
  date: string; // yyyy-mm-dd
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  role: string;
  hourly_rate: number;
  count?: number;
  location_text?: string;
  site_label?: string;
  site_latitude?: number | null;
  site_longitude?: number | null;
  notes?: string;
};

export function scheduleShift(input: ScheduleShiftInput) {
  return postJson("/api/agency/scheduled-booking", input);
}

// ── Post job to the marketplace board ────────────────────────────────────────

export type PostJobInput = {
  event_name: string;
  event_date: string; // yyyy-mm-dd
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  role: string;
  hourly_rate: number;
  count: number;
  location_text?: string;
  site_label?: string;
  site_latitude?: number | null;
  site_longitude?: number | null;
  notes?: string;
};

function toIso(date: string, time: string): string {
  return new Date(`${date}T${time.length === 5 ? `${time}:00` : time}`).toISOString();
}

/**
 * Post an open job to the marketplace board — the mobile mirror of the web
 * agency `NewBookingFlow` "Post job" path. Unlike the roster scheduler this
 * booking is NOT `self_managed`: shifts go up unassigned for any nearby guard
 * to claim, and no Stripe payment is taken (agencies settle via their own
 * payroll terms). Runs client-side under RLS, then pings notify-guards.
 */
export async function postJobToBoard(agencyId: string, input: PostJobInput) {
  if (!supabase) throw new Error("Not connected");
  const sb = supabase;

  const scheduledStart = toIso(input.event_date, input.start_time);
  let scheduledEnd = toIso(input.event_date, input.end_time);
  if (new Date(scheduledEnd) <= new Date(scheduledStart)) {
    scheduledEnd = new Date(new Date(scheduledEnd).getTime() + 24 * 3600 * 1000).toISOString();
  }
  if (new Date(scheduledEnd).getTime() <= Date.now()) {
    throw new Error("That shift ends in the past. Adjust the date or times and try again.");
  }

  const rate = Number(input.hourly_rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Enter a valid hourly rate.");
  const slots = Math.max(1, Math.min(50, Math.floor(Number(input.count) || 1)));
  const hours = Math.max(0, (new Date(scheduledEnd).getTime() - new Date(scheduledStart).getTime()) / 3_600_000);
  const estimatedTotal = Math.round(rate * hours * slots * 100) / 100;
  const siteLabel = input.site_label || input.location_text || null;

  const { data: booking, error: bookingErr } = await sb
    .from("bookings")
    .insert({
      agency_id: agencyId,
      status: "pending",
      payment_status: "unpaid",
      auto_assign: true,
      event_name: input.event_name,
      event_date: input.event_date,
      start_time: input.start_time,
      end_time: input.end_time,
      site_label: siteLabel,
      site_address_text: input.location_text || siteLabel,
      site_latitude: input.site_latitude ?? null,
      site_longitude: input.site_longitude ?? null,
      brief_notes: input.notes || null,
      staff_requirements: [{ role: input.role, count: slots, rate_pence: Math.round(rate * 100) }],
      estimated_total: estimatedTotal,
    })
    .select("id")
    .single();

  if (bookingErr || !booking) {
    throw new Error(bookingErr?.message || "Could not post this job. Please try again.");
  }

  const shiftRows = Array.from({ length: slots }, () => ({
    booking_id: booking.id,
    agency_id: agencyId,
    personnel_id: null,
    role: input.role,
    hourly_rate: rate,
    scheduled_start: scheduledStart,
    scheduled_end: scheduledEnd,
    status: "pending" as const,
  }));

  const { error: shiftErr } = await sb.from("shifts").insert(shiftRows);
  if (shiftErr) {
    // Roll back the empty booking so we don't leave a shell on the board.
    await sb.from("bookings").delete().eq("id", booking.id);
    throw new Error("Could not create the shifts for this job. Please try again.");
  }

  // Fan out to nearby guards. Best-effort — the job is already live on the board.
  try {
    const token = await authToken();
    await fetchApi("/api/shifts/notify-guards", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ booking_id: booking.id }),
    });
  } catch {
    // ignore — guards can still discover the job in the marketplace feed
  }

  return { booking_id: booking.id as string };
}

// ── Assign / unassign roster guards ───────────────────────────────────────────

export function assignShift(shiftId: string, personnelId: string) {
  return postJson("/api/agency/assign-shift", { shift_id: shiftId, personnel_id: personnelId });
}

export function unassignShift(shiftId: string) {
  return postJson("/api/agency/unassign-shift", { shift_id: shiftId });
}

/**
 * Push a booking's unfilled shifts at nearby guards on the marketplace.
 *
 * The last resort when nobody on the roster can cover a gap: the server matches
 * on distance and sends the push, so the radius is the only knob worth exposing.
 */
export function broadcastToNearbyGuards(bookingId: string, radiusMiles?: number) {
  return postJson<{ guards_notified?: number }>("/api/shifts/notify-guards", {
    booking_id: bookingId,
    radius_miles: radiusMiles,
  });
}

/** What a previous broadcast did, so the UI can stop somebody sending it twice. */
export type BroadcastStatus = {
  last_sent_at: string | null;
  guards_notified: number;
  /** Offers still awaiting a response — the broadcast is arguably still working. */
  pending: number;
  expires_at: string | null;
};

export async function fetchBroadcastStatuses(
  bookingIds: string[],
): Promise<Record<string, BroadcastStatus>> {
  const ids = Array.from(new Set(bookingIds.filter(Boolean)));
  if (ids.length === 0) return {};
  const res = await getJson<{ statuses?: Record<string, BroadcastStatus> }>(
    `/api/shifts/notify-guards?booking_ids=${ids.map(encodeURIComponent).join(",")}`,
  );
  return res.statuses ?? {};
}

// ── Mid-shift resolution ──────────────────────────────────────────────────────

export type ResolveAction = "cancel" | "close_early" | "find_cover";

export function resolveShift(shiftId: string, action: ResolveAction, opts?: { reason?: string; force?: boolean }) {
  return postJson(`/api/agency/shifts/${shiftId}/resolve`, {
    action,
    reason: opts?.reason,
    force: opts?.force,
  });
}

// ── Cancellations ─────────────────────────────────────────────────────────────

export function cancelShiftSlot(shiftId: string, reason?: string) {
  return postJson(`/api/agency/shifts/${shiftId}/cancel`, { reason });
}

export function cancelBooking(bookingId: string, reason?: string) {
  return postJson(`/api/agency/bookings/${bookingId}/cancel`, { reason });
}

// ── Staff ─────────────────────────────────────────────────────────────────────

export function inviteStaff(input: {
  personnel_id: string;
  role: string;
  hourly_rate?: number | string;
  message?: string;
}) {
  return postJson("/api/agency/invite-staff", input);
}
