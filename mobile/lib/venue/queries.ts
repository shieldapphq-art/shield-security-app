/**
 * Venue-scoped data helpers for the venue mobile shell.
 *
 * Venues care about their own bookings and who is on their door tonight — not
 * the agency's multi-site roster. These queries stay deliberately narrow:
 * bookings the venue owns, and the shifts attached to them.
 */

import { supabase } from "../supabase";
import type {
  AgencyIncident,
  AgencyPostShiftSummary,
  PendingIncidentReport,
} from "../agency";

export type VenueBooking = {
  id: string;
  event_name: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  status: string;
  estimated_total: number | null;
  final_total: number | null;
  site_label: string | null;
  totalShifts: number;
  filledShifts: number;
};

export type VenueLiveShift = {
  id: string;
  booking_id: string | null;
  event_name: string | null;
  site_label: string | null;
  role: string | null;
  status: string;
  scheduled_start: string | null;
  scheduled_end: string | null;
  personnel_id: string | null;
  guardName: string | null;
  check_in_method?: "geofence" | "selfie" | null;
  check_in_selfie_path?: string | null;
  check_in_selfie_review_status?: "pending" | "confirmed" | "rejected" | null;
  venue_confirmed?: boolean | null;
  total_pay?: number | null;
  hours_worked?: number | null;
};

type BookingRow = {
  id: string;
  event_name: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  status: string;
  estimated_total: number | null;
  final_total: number | null;
  site_label: string | null;
};

/** All bookings owned by this venue, with staffed/filled counts folded in. */
export async function fetchVenueBookings(venueId: string): Promise<VenueBooking[]> {
  if (!supabase) return [];

  const { data: rows, error } = await supabase
    .from("bookings")
    .select(
      "id, event_name, event_date, start_time, end_time, status, estimated_total, final_total, site_label",
    )
    .eq("venue_id", venueId)
    .order("event_date", { ascending: false });

  if (error) throw error;

  const bookings = (rows ?? []) as BookingRow[];
  if (bookings.length === 0) return [];

  const ids = bookings.map((b) => b.id);
  const fill = new Map<string, { total: number; filled: number }>();

  const { data: shifts } = await supabase
    .from("shifts")
    .select("id, booking_id, personnel_id")
    .in("booking_id", ids);

  for (const s of (shifts ?? []) as { booking_id: string | null; personnel_id: string | null }[]) {
    if (!s.booking_id) continue;
    const prev = fill.get(s.booking_id) ?? { total: 0, filled: 0 };
    prev.total += 1;
    if (s.personnel_id) prev.filled += 1;
    fill.set(s.booking_id, prev);
  }

  return bookings.map((b) => {
    const counts = fill.get(b.id) ?? { total: 0, filled: 0 };
    return { ...b, totalShifts: counts.total, filledShifts: counts.filled };
  });
}

/**
 * Shifts on this venue's bookings whose window overlaps the next/last 24h —
 * i.e. who is on site now, due on site, or arriving shortly.
 */
export async function fetchVenueLiveShifts(venueId: string): Promise<VenueLiveShift[]> {
  if (!supabase) return [];

  const { data: bookingRows } = await supabase
    .from("bookings")
    .select("id, event_name, site_label, check_in_method")
    .eq("venue_id", venueId);

  const bookings = (bookingRows ?? []) as {
    id: string;
    event_name: string | null;
    site_label: string | null;
    check_in_method?: "geofence" | "selfie" | null;
  }[];
  if (bookings.length === 0) return [];

  const bookingMap = new Map(bookings.map((b) => [b.id, b]));
  const ids = bookings.map((b) => b.id);

  const now = Date.now();
  const windowStart = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const windowEnd = new Date(now + 24 * 60 * 60 * 1000).toISOString();

  const { data: shifts, error } = await supabase
    .from("shifts")
    .select(
      "id, booking_id, role, status, scheduled_start, scheduled_end, personnel_id, check_in_selfie_path, check_in_selfie_review_status, venue_confirmed, total_pay, hours_worked, personnel:personnel_id(display_name)",
    )
    .in("booking_id", ids)
    .gte("scheduled_end", windowStart)
    .lte("scheduled_start", windowEnd)
    .order("scheduled_start", { ascending: true });

  if (error) throw error;

  return ((shifts ?? []) as unknown as {
    id: string;
    booking_id: string | null;
    role: string | null;
    status: string;
    scheduled_start: string | null;
    scheduled_end: string | null;
    personnel_id: string | null;
    check_in_selfie_path?: string | null;
    check_in_selfie_review_status?: "pending" | "confirmed" | "rejected" | null;
    venue_confirmed?: boolean | null;
    total_pay?: number | null;
    hours_worked?: number | null;
    personnel: { display_name: string | null } | null;
  }[]).map((s) => {
    const booking = s.booking_id ? bookingMap.get(s.booking_id) : null;
    return {
      id: s.id,
      booking_id: s.booking_id,
      event_name: booking?.event_name ?? null,
      site_label: booking?.site_label ?? null,
      role: s.role,
      status: s.status,
      scheduled_start: s.scheduled_start,
      scheduled_end: s.scheduled_end,
      personnel_id: s.personnel_id,
      guardName: s.personnel?.display_name ?? null,
      check_in_method: booking?.check_in_method ?? "geofence",
      check_in_selfie_path: s.check_in_selfie_path ?? null,
      check_in_selfie_review_status: s.check_in_selfie_review_status ?? null,
      venue_confirmed: s.venue_confirmed ?? null,
      total_pay: s.total_pay ?? null,
      hours_worked: s.hours_worked ?? null,
    };
  });
}

/** Booking ids owned by this venue. */
async function venueBookingIds(venueId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data } = await supabase.from("bookings").select("id").eq("venue_id", venueId);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

/** Shift ids on this venue's bookings. */
async function venueShiftIds(bookingIds: string[]): Promise<string[]> {
  if (!supabase || bookingIds.length === 0) return [];
  const { data } = await supabase.from("shifts").select("id").in("booking_id", bookingIds);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

/**
 * Incident reports logged on this venue's shifts.
 *
 * Scoped explicitly by the venue's own booking -> shift ids so a venue only
 * ever sees incidents from its own sites. Returns [] gracefully if the table
 * isn't reachable (RLS / missing table) rather than throwing into the UI.
 */
export async function fetchVenueIncidents(venueId: string): Promise<AgencyIncident[]> {
  if (!supabase) return [];
  try {
    const bookingIds = await venueBookingIds(venueId);
    const shiftIds = await venueShiftIds(bookingIds);
    if (shiftIds.length === 0) return [];
    const { data, error } = await supabase
      .from("incidents")
      .select(
        `id, type, severity, description, actions_taken, occurred_at, created_at, acknowledged, police_involved,
         personnel:personnel_id(display_name),
         shift:shift_id(booking:booking_id(event_name, event_date, site_label, site_address_text))`,
      )
      .in("shift_id", shiftIds)
      .order("occurred_at", { ascending: false })
      .limit(50);
    if (error) return [];
    return ((data as any[] | null) ?? []).map((inc) => {
      const booking = Array.isArray(inc.shift?.booking) ? inc.shift.booking[0] : inc.shift?.booking;
      const personnel = Array.isArray(inc.personnel) ? inc.personnel[0] : inc.personnel;
      const timestamp = inc.occurred_at || inc.created_at;
      return {
        id: inc.id,
        reference: String(inc.id).slice(0, 8).toUpperCase(),
        eventName: booking?.event_name ?? "Shift",
        eventDate: booking?.event_date ?? timestamp?.split("T")[0] ?? "",
        reportedBy: personnel?.display_name ?? "Security staff",
        occurredAt: timestamp ? new Date(timestamp).toLocaleString("en-GB") : "Not recorded",
        type: inc.type ?? "other",
        severity: inc.severity ?? "medium",
        location: booking?.site_label || booking?.site_address_text || "Not recorded",
        description: inc.description ?? "No description",
        actionsTaken: inc.actions_taken ?? "See post-shift summary",
        policeInvolved: Boolean(inc.police_involved),
        acknowledged: Boolean(inc.acknowledged),
      } as AgencyIncident;
    });
  } catch {
    return [];
  }
}

/** Post-shift summaries for this venue's shifts. */
export async function fetchVenuePostShiftSummaries(
  venueId: string,
): Promise<AgencyPostShiftSummary[]> {
  if (!supabase) return [];
  try {
    const bookingIds = await venueBookingIds(venueId);
    const shiftIds = await venueShiftIds(bookingIds);
    if (shiftIds.length === 0) return [];
    const { data, error } = await supabase
      .from("post_shift_summaries")
      .select(
        `id, created_at, total_incidents, summary_text, shift_notes,
         personnel:personnel_id(display_name),
         shift:shift_id(booking:booking_id(event_name, event_date))`,
      )
      .in("shift_id", shiftIds)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return [];
    return ((data as any[] | null) ?? []).map((s) => {
      const booking = Array.isArray(s.shift?.booking) ? s.shift.booking[0] : s.shift?.booking;
      const personnel = Array.isArray(s.personnel) ? s.personnel[0] : s.personnel;
      return {
        id: s.id,
        created_at: s.created_at,
        personnel_name: personnel?.display_name ?? "Security staff",
        total_incidents: s.total_incidents ?? 0,
        summary_text: s.summary_text,
        shift_notes: s.shift_notes,
        event_name: booking?.event_name ?? "Shift report",
        event_date: booking?.event_date ?? s.created_at?.split("T")[0] ?? "",
      } as AgencyPostShiftSummary;
    });
  } catch {
    return [];
  }
}

/** Completed shifts on this venue with no incident report submitted yet. */
export async function fetchVenuePendingIncidentReports(
  venueId: string,
): Promise<PendingIncidentReport[]> {
  if (!supabase) return [];
  try {
    const bookingIds = await venueBookingIds(venueId);
    if (bookingIds.length === 0) return [];
    const { data, error } = await supabase
      .from("shifts")
      .select(
        `id, booking_id, status, actual_start, scheduled_start, incident_report_requested,
         personnel:personnel_id(display_name),
         booking:booking_id(event_name, event_date)`,
      )
      .in("booking_id", bookingIds)
      .not("personnel_id", "is", null)
      .not("incident_report_submitted", "is", true)
      .order("scheduled_start", { ascending: false })
      .limit(40);
    if (error) return [];
    return ((data as any[] | null) ?? [])
      .filter((row) => Boolean(row.actual_start) || row.status === "checked_out")
      .map((row) => {
        const booking = Array.isArray(row.booking) ? row.booking[0] : row.booking;
        const personnel = Array.isArray(row.personnel) ? row.personnel[0] : row.personnel;
        const start = row.actual_start || row.scheduled_start;
        return {
          id: row.id,
          bookingId: row.booking_id ?? null,
          eventName: booking?.event_name ?? "Shift",
          date: booking?.event_date ?? (start ? String(start).split("T")[0] : ""),
          staffName: personnel?.display_name ?? "Security staff",
          requested: Boolean(row.incident_report_requested),
        } as PendingIncidentReport;
      });
  } catch {
    return [];
  }
}

/** Personnel IDs this venue has starred as preferred. */
export async function fetchPreferredPersonnelIds(venueId: string): Promise<Set<string>> {
  if (!supabase) return new Set();
  const { data } = await supabase
    .from("preferred_staff")
    .select("personnel_id")
    .eq("venue_id", venueId);
  return new Set(
    ((data ?? []) as { personnel_id: string | null }[])
      .map((r) => r.personnel_id)
      .filter((id): id is string => Boolean(id)),
  );
}

/** Personnel IDs this venue has blocked — hide them from Find staff. */
export async function fetchBlockedPersonnelIds(venueId: string): Promise<Set<string>> {
  if (!supabase) return new Set();
  const { data } = await supabase
    .from("blocked_staff")
    .select("personnel_id")
    .eq("venue_id", venueId);
  return new Set(
    ((data ?? []) as { personnel_id: string | null }[])
      .map((r) => r.personnel_id)
      .filter((id): id is string => Boolean(id)),
  );
}

/** Star or unstar a guard on this venue's preferred list. */
export async function setPreferredStaff(
  venueId: string,
  personnelId: string,
  preferred: boolean,
): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  if (preferred) {
    // Clear a block if one exists — you can't prefer someone you've blocked.
    await supabase.from("blocked_staff").delete().eq("venue_id", venueId).eq("personnel_id", personnelId);
    const { error } = await supabase.from("preferred_staff").upsert(
      { venue_id: venueId, personnel_id: personnelId },
      { onConflict: "venue_id,personnel_id" },
    );
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("preferred_staff")
      .delete()
      .eq("venue_id", venueId)
      .eq("personnel_id", personnelId);
    if (error) throw new Error(error.message);
  }
}

