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
import { toCanonicalStaffRequirements } from "../pricing";
import { eachLocalDate, toISODate } from "../bookingWizard";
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

export type PostJobStaffRequirement = {
  role: string;
  count: number;
  rate: number;
};

export type PostJobPromoteArea = {
  label: string;
  latitude: number;
  longitude: number;
};

export type PostJobSiteInput = {
  venue_location_id?: string | null;
  site_label: string;
  site_address_text: string;
  site_latitude: number;
  site_longitude: number;
  site_country_code?: string;
  /** When posting a new place, optionally save to the agency site library. */
  save_new_site?: boolean;
  new_site?: {
    label: string;
    address_line1?: string;
    city?: string;
    postcode?: string;
    country_code?: string;
  };
};

export type PostJobInput = {
  event_name: string;
  event_date: string;
  event_end_date: string;
  start_time: string;
  end_time: string;
  staff_requirements: PostJobStaffRequirement[];
  notes?: string;
  site: PostJobSiteInput;
  /** Drawn on-site boundary, or null for pin + 100 m radius fallback. */
  site_geofence_polygon?: import("../geo/polygon").GeoJsonPolygon | null;
  promote_areas?: PostJobPromoteArea[];
  post_to_board: boolean;
  selected_staff_ids?: string[];
};

/** @deprecated Use PostJobInput — kept for scheduler compatibility. */
export type LegacyPostJobInput = {
  event_name: string;
  event_date: string;
  start_time: string;
  end_time: string;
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

function scheduledRange(dateStr: string, startTime: string, endTime: string) {
  const scheduledStart = toIso(dateStr, startTime);
  let scheduledEnd = toIso(dateStr, endTime);
  if (new Date(scheduledEnd) <= new Date(scheduledStart)) {
    scheduledEnd = new Date(new Date(scheduledEnd).getTime() + 24 * 3600 * 1000).toISOString();
  }
  return { scheduledStart, scheduledEnd };
}

async function persistAgencySite(
  agencyId: string,
  site: PostJobSiteInput,
): Promise<{
  venue_location_id: string | null;
  site_label: string;
  site_address_text: string;
  site_latitude: number;
  site_longitude: number;
  site_country_code: string;
}> {
  if (site.venue_location_id) {
    return {
      venue_location_id: site.venue_location_id,
      site_label: site.site_label,
      site_address_text: site.site_address_text,
      site_latitude: site.site_latitude,
      site_longitude: site.site_longitude,
      site_country_code: (site.site_country_code || "GB").toUpperCase(),
    };
  }

  let venueLocationId: string | null = null;
  if (site.save_new_site && site.new_site && supabase) {
    const payload: Record<string, unknown> = {
      agency_id: agencyId,
      label: site.new_site.label.trim(),
      address_line1: site.new_site.address_line1?.trim() || null,
      city: site.new_site.city?.trim() || null,
      postcode: site.new_site.postcode?.trim() || null,
      latitude: site.site_latitude,
      longitude: site.site_longitude,
      country_code: (site.new_site.country_code || site.site_country_code || "GB").toUpperCase(),
    };
    const { data, error } = await supabase.from("venue_locations").insert(payload).select("id").single();
    if (!error && data?.id) venueLocationId = data.id;
  }

  return {
    venue_location_id: venueLocationId,
    site_label: site.site_label.trim(),
    site_address_text: site.site_address_text.trim() || site.site_label.trim(),
    site_latitude: site.site_latitude,
    site_longitude: site.site_longitude,
    site_country_code: (site.site_country_code || "GB").toUpperCase(),
  };
}

/**
 * Post an open job to the marketplace board — mobile mirror of web agency
 * NewBookingFlow. Multi-day, multi-role, optional roster handpick, no Stripe.
 */
export async function postJobToBoard(agencyId: string, input: PostJobInput | LegacyPostJobInput) {
  if (!supabase) throw new Error("Not connected");
  const sb = supabase;

  // Legacy single-day path (scheduler / old callers).
  if ("role" in input && !("staff_requirements" in input)) {
    const legacy = input as LegacyPostJobInput;
    return postJobToBoard(agencyId, {
      event_name: legacy.event_name,
      event_date: legacy.event_date,
      event_end_date: legacy.event_date,
      start_time: legacy.start_time,
      end_time: legacy.end_time,
      staff_requirements: [{ role: legacy.role, count: legacy.count, rate: legacy.hourly_rate }],
      notes: legacy.notes,
      site: {
        site_label: legacy.site_label || legacy.location_text || "Site",
        site_address_text: legacy.location_text || legacy.site_label || "",
        site_latitude: legacy.site_latitude ?? 0,
        site_longitude: legacy.site_longitude ?? 0,
      },
      post_to_board: true,
    });
  }

  const job = input as PostJobInput;
  if (!job.staff_requirements.length) throw new Error("Add at least one role.");
  if (!job.post_to_board && !(job.selected_staff_ids?.length)) {
    throw new Error("Post to the job board or select staff from your roster.");
  }

  const startDate = new Date(`${job.event_date}T12:00:00`);
  const endDate = new Date(`${job.event_end_date}T12:00:00`);
  const datesToBook = eachLocalDate(startDate, endDate).filter((day) => {
    const { scheduledEnd } = scheduledRange(toISODate(day), job.start_time, job.end_time);
    return new Date(scheduledEnd).getTime() > Date.now();
  });
  if (datesToBook.length === 0) {
    throw new Error("Every selected day has already ended. Adjust the dates or times.");
  }

  if (!Number.isFinite(job.site.site_latitude) || !Number.isFinite(job.site.site_longitude)) {
    throw new Error("Set a check-in location before posting.");
  }

  const siteSnap = await persistAgencySite(agencyId, job.site);
  const canonicalStaffRequirements = toCanonicalStaffRequirements(
    job.staff_requirements.map((r) => ({
      role: r.role,
      count: Math.max(1, r.count),
      rate: r.rate,
    })),
  );

  const hours = (() => {
    const { scheduledStart, scheduledEnd } = scheduledRange(toISODate(datesToBook[0]), job.start_time, job.end_time);
    return Math.max(0, (new Date(scheduledEnd).getTime() - new Date(scheduledStart).getTime()) / 3_600_000);
  })();

  const totalStaff = canonicalStaffRequirements.reduce((s, r) => s + r.count, 0);
  const estimatedTotal =
    Math.round(
      canonicalStaffRequirements.reduce((sum, r) => sum + r.count * (r.rate_pence / 100) * hours, 0) *
        datesToBook.length *
        100,
    ) / 100;

  const basePayload: Record<string, unknown> = {
    agency_id: agencyId,
    venue_location_id: siteSnap.venue_location_id,
    site_label: siteSnap.site_label,
    site_address_text: siteSnap.site_address_text,
    site_latitude: siteSnap.site_latitude,
    site_longitude: siteSnap.site_longitude,
    event_name: job.event_name.trim(),
    event_date: toISODate(datesToBook[0]),
    start_time: job.start_time,
    end_time: job.end_time,
    brief_notes: job.notes?.trim() || null,
    staff_requirements: canonicalStaffRequirements,
    status: "pending",
    estimated_total: estimatedTotal,
    platform_fee: 0,
    auto_assign: job.post_to_board,
    payment_status: "unpaid",
  };

  const payloads: Record<string, unknown>[] = [
    { ...basePayload, site_country_code: siteSnap.site_country_code, promote_areas: job.promote_areas ?? [] },
    { ...basePayload, site_country_code: siteSnap.site_country_code },
    basePayload,
  ];

  let booking: { id: string } | null = null;
  let bookingErr: any = null;
  for (const payload of payloads) {
    ({ data: booking, error: bookingErr } = await sb.from("bookings").insert(payload).select("id").single());
    if (!bookingErr) break;
    const msg = String(bookingErr?.message || "");
    if (!msg.includes("column") && !msg.includes("schema")) break;
  }
  if (bookingErr || !booking) {
    throw new Error(bookingErr?.message || "Could not post this job. Please try again.");
  }

  if (job.site_geofence_polygon) {
    const { error: geoErr } = await sb
      .from("bookings")
      .update({ site_geofence_polygon: job.site_geofence_polygon })
      .eq("id", booking.id);
    if (geoErr) {
      console.warn("[postJobToBoard] geofence snapshot failed:", geoErr.message);
    } else if (siteSnap.venue_location_id) {
      await sb
        .from("venue_locations")
        .update({ geofence_polygon: job.site_geofence_polygon })
        .eq("id", siteSnap.venue_location_id);
    }
  }

  const roleSlots = canonicalStaffRequirements.flatMap((req) =>
    Array.from({ length: req.count }, () => ({ role: req.role, rate: req.rate_pence / 100 })),
  );

  const rosterRates = new Map<string, number>();
  if (job.selected_staff_ids?.length) {
    const { data: rosterRows } = await sb
      .from("agency_staff")
      .select("personnel:personnel_id(id, hourly_rate)")
      .eq("agency_id", agencyId)
      .eq("is_active", true)
      .in("personnel_id", job.selected_staff_ids);
    for (const row of rosterRows || []) {
      const p = Array.isArray((row as any).personnel) ? (row as any).personnel[0] : (row as any).personnel;
      if (p?.id) rosterRates.set(p.id, Number(p.hourly_rate) || 0);
    }
  }

  const shiftsToInsert: Record<string, unknown>[] = [];
  let unassignedCount = 0;

  for (const day of datesToBook) {
    const dateStr = toISODate(day);
    const { scheduledStart, scheduledEnd } = scheduledRange(dateStr, job.start_time, job.end_time);
    let assigned = 0;

    if (job.selected_staff_ids?.length) {
      for (const personnelId of job.selected_staff_ids) {
        if (assigned >= roleSlots.length) break;
        const slot = roleSlots[assigned];
        shiftsToInsert.push({
          booking_id: booking.id,
          agency_id: agencyId,
          personnel_id: personnelId,
          role: slot.role,
          hourly_rate: rosterRates.get(personnelId) || slot.rate,
          scheduled_start: scheduledStart,
          scheduled_end: scheduledEnd,
          status: "pending",
        });
        assigned += 1;
      }
    }

    const shouldPostRemainder = job.post_to_board || assigned < roleSlots.length;
    if (shouldPostRemainder) {
      for (let i = assigned; i < roleSlots.length; i += 1) {
        const slot = roleSlots[i];
        shiftsToInsert.push({
          booking_id: booking.id,
          agency_id: agencyId,
          personnel_id: null,
          role: slot.role,
          hourly_rate: slot.rate,
          scheduled_start: scheduledStart,
          scheduled_end: scheduledEnd,
          status: "pending",
        });
        unassignedCount += 1;
      }
    }
  }

  if (shiftsToInsert.length === 0) {
    await sb.from("bookings").delete().eq("id", booking.id);
    throw new Error("No shifts to create. Check staff requirements.");
  }

  const { error: shiftErr } = await sb.from("shifts").insert(shiftsToInsert);
  if (shiftErr) {
    await sb.from("bookings").delete().eq("id", booking.id);
    throw new Error("Could not create shifts for this job. Please try again.");
  }

  if (unassignedCount > 0) {
    try {
      const token = await authToken();
      await fetchApi("/api/shifts/notify-guards", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ booking_id: booking.id }),
      });
    } catch {
      // Job is live — guards can still find it in the feed.
    }
  }

  return {
    booking_id: booking.id,
    shifts_created: shiftsToInsert.length,
    guards_notified: unassignedCount > 0,
    total_staff: totalStaff,
    day_count: datesToBook.length,
  };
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

export type UpdateBookingInput = {
  event_name?: string;
  event_date?: string;
  start_time?: string;
  end_time?: string;
  brief_notes?: string | null;
  site_label?: string | null;
  site_address_text?: string | null;
  site_latitude?: number | null;
  site_longitude?: number | null;
};

export function updateBooking(bookingId: string, input: UpdateBookingInput) {
  return sendJson<{ success: boolean; booking?: unknown }>("PATCH", `/api/agency/bookings/${bookingId}`, input);
}

export type UpdateShiftInput = {
  scheduled_start?: string;
  scheduled_end?: string;
  role?: string;
  hourly_rate?: number;
  brief_notes?: string;
};

export function updateShift(shiftId: string, input: UpdateShiftInput) {
  return sendJson<{ success: boolean; shift?: unknown }>("PATCH", `/api/agency/shifts/${shiftId}`, input);
}

/** Save or clear the drawn on-site boundary for a booking. */
export function updateBookingGeofence(bookingId: string, polygon: unknown | null) {
  return sendJson<{ success: boolean }>("PATCH", `/api/bookings/${bookingId}/geofence`, { polygon });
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

/** Withdraw a pending invite and send a fresh one (same terms). */
export async function resendInvitation(invite: {
  id: string;
  personnel_id: string;
  role: string | null;
  hourly_rate: number | null;
}) {
  const sb = supabase;
  if (!sb) throw new Error("Not connected");
  const { error: delErr } = await sb
    .from("agency_invitations")
    .delete()
    .eq("id", invite.id)
    .eq("status", "pending");
  if (delErr) throw new Error(delErr.message);
  return inviteStaff({
    personnel_id: invite.personnel_id,
    role: invite.role ?? "door_supervisor",
    hourly_rate: invite.hourly_rate != null ? invite.hourly_rate / 100 : undefined,
  });
}
