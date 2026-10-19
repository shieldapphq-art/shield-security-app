/**
 * Agency read paths — direct Supabase queries under RLS.
 *
 * The mobile client runs with the signed-in user's JWT (anon key + AsyncStorage
 * session), so every query here is constrained by the same `get_my_agency_id()`
 * row-level-security policies the web app relies on. Anything that needs the
 * service-role key (push, cover engine, cross-tenant writes) lives in `api.ts`.
 *
 * Queries are defensive: tables added by later migrations (shift_gps_log,
 * sos_alerts) may be absent on some environments, so those helpers swallow
 * "table missing" errors and return empty rather than throwing.
 */

import { supabase } from "../supabase";
import { avatarUrlsByOwnerId } from "../avatarUrls";
import { outerRing, polygonCentroid } from "../geo/polygon";

export type AgencyBooking = {
  id: string;
  event_name: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  status: string;
  site_label: string | null;
  site_address_text: string | null;
  site_latitude: number | null;
  site_longitude: number | null;
  brief_notes: string | null;
  estimated_total: number | null;
  self_managed: boolean | null;
  agency_id: string | null;
  venue_id: string | null;
  payment_status: string | null;
  created_at: string | null;
  /** Derived from the joined shifts. */
  totalShifts: number;
  filledShifts: number;
  source: "owned" | "staffed";
};

export type AgencyShift = {
  id: string;
  booking_id: string | null;
  personnel_id: string | null;
  role: string | null;
  hourly_rate: number | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: string;
  actual_start: string | null;
  actual_end: string | null;
  guardName: string | null;
  guardUserId: string | null;
  guardAvatarUrl: string | null;
};

export type RosterGuard = {
  id: string; // personnel id
  user_id: string | null;
  display_name: string;
  city: string | null;
  avatar_url: string | null;
  shield_score: number | null;
  hourly_rate: number | null;
  is_available: boolean | null;
};

export type AgencyInvitation = {
  id: string;
  personnel_id: string;
  role: string | null;
  hourly_rate: number | null;
  status: string;
  created_at: string | null;
  expires_at: string | null;
  guardName: string | null;
  city: string | null;
  skills: string[];
};

export type AgencyNotification = {
  id: string;
  type: string | null;
  title: string | null;
  body: string | null;
  is_read: boolean | null;
  created_at: string | null;
  data: Record<string, any> | null;
};

function client() {
  if (!supabase) throw new Error("Not connected");
  return supabase;
}

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  return err?.code === "42P01" || Boolean(err?.message?.includes("does not exist"));
}

// ── Bookings ───────────────────────────────────────────────────────────────

/**
 * Bookings this agency owns (agency_id) or staffs (a shift with this agency_id).
 * Mirrors the web BookingsList union so mobile shows the same rows.
 */
export async function fetchAgencyBookings(agencyId: string): Promise<AgencyBooking[]> {
  const sb = client();
  const cols =
    "id, event_name, event_date, start_time, end_time, status, site_label, site_address_text, site_latitude, site_longitude, brief_notes, estimated_total, self_managed, agency_id, venue_id, payment_status, created_at";

  const [ownedRes, staffedShiftRes] = await Promise.all([
    sb.from("bookings").select(cols).eq("agency_id", agencyId),
    sb.from("shifts").select("booking_id").eq("agency_id", agencyId),
  ]);

  const owned = (ownedRes.data as any[] | null) ?? [];
  const ownedIds = new Set(owned.map((b) => b.id));

  const staffedBookingIds = [
    ...new Set(
      ((staffedShiftRes.data as { booking_id: string | null }[] | null) ?? [])
        .map((s) => s.booking_id)
        .filter((id): id is string => Boolean(id) && !ownedIds.has(id!)),
    ),
  ];

  let staffed: any[] = [];
  if (staffedBookingIds.length > 0) {
    const { data } = await sb.from("bookings").select(cols).in("id", staffedBookingIds);
    staffed = (data as any[] | null) ?? [];
  }

  const all = [
    ...owned.map((b) => ({ row: b, source: "owned" as const })),
    ...staffed.map((b) => ({ row: b, source: "staffed" as const })),
  ];
  if (all.length === 0) return [];

  // One shift count query for all bookings, grouped in memory.
  const bookingIds = all.map((b) => b.row.id);
  const { data: shiftRows } = await sb
    .from("shifts")
    .select("booking_id, personnel_id, status")
    .in("booking_id", bookingIds);

  const counts = new Map<string, { total: number; filled: number }>();
  for (const s of (shiftRows as { booking_id: string; personnel_id: string | null; status: string }[] | null) ?? []) {
    const c = counts.get(s.booking_id) ?? { total: 0, filled: 0 };
    if (s.status !== "cancelled") {
      c.total += 1;
      if (s.personnel_id) c.filled += 1;
    }
    counts.set(s.booking_id, c);
  }

  return all
    .map(({ row, source }) => {
      const c = counts.get(row.id) ?? { total: 0, filled: 0 };
      return {
        ...(row as Omit<AgencyBooking, "totalShifts" | "filledShifts" | "source">),
        totalShifts: c.total,
        filledShifts: c.filled,
        source,
      } as AgencyBooking;
    })
    .sort((a, b) => (b.event_date ?? "").localeCompare(a.event_date ?? ""));
}

export async function fetchBookingDetail(
  bookingId: string,
  agencyId?: string | null,
): Promise<{ booking: AgencyBooking | null; shifts: AgencyShift[] }> {
  const sb = client();
  const { data: booking } = await sb
    .from("bookings")
    .select(
      "id, event_name, event_date, start_time, end_time, status, site_label, site_address_text, site_latitude, site_longitude, brief_notes, estimated_total, self_managed, agency_id, venue_id, payment_status, created_at",
    )
    .eq("id", bookingId)
    .maybeSingle();

  const { data: shiftRows } = await sb
    .from("shifts")
    .select(
      "id, booking_id, personnel_id, role, hourly_rate, scheduled_start, scheduled_end, status, actual_start, actual_end, personnel:personnel_id(display_name, user_id)",
    )
    .eq("booking_id", bookingId)
    .order("scheduled_start", { ascending: true });

  const userIds = ((shiftRows as any[] | null) ?? [])
    .map((s) => {
      const p = Array.isArray(s.personnel) ? s.personnel[0] : s.personnel;
      return p?.user_id ?? null;
    })
    .filter(Boolean) as string[];
  const avatars = await avatarsByUserId(userIds);

  const shifts: AgencyShift[] = ((shiftRows as any[] | null) ?? []).map((s) => {
    const p = Array.isArray(s.personnel) ? s.personnel[0] : s.personnel;
    const guardUserId = p?.user_id ?? null;
    return {
      id: s.id,
      booking_id: s.booking_id,
      personnel_id: s.personnel_id,
      role: s.role,
      hourly_rate: s.hourly_rate,
      scheduled_start: s.scheduled_start,
      scheduled_end: s.scheduled_end,
      status: s.status,
      actual_start: s.actual_start,
      actual_end: s.actual_end,
      guardName: p?.display_name ?? null,
      guardUserId,
      guardAvatarUrl: guardUserId ? avatars.get(guardUserId) ?? null : null,
    };
  });

  const source: "owned" | "staffed" =
    booking && agencyId && booking.agency_id === agencyId ? "owned" : "staffed";

  const detail = booking
    ? ({
        ...(booking as any),
        totalShifts: shifts.filter((s) => s.status !== "cancelled").length,
        filledShifts: shifts.filter((s) => s.personnel_id && s.status !== "cancelled").length,
        source,
      } as AgencyBooking)
    : null;

  return { booking: detail, shifts };
}

// ── Roster / staff ────────────────────────────────────────────────────────

/** Avatars keyed by the personnel row's `user_id`. */
async function avatarsByUserId(userIds: (string | null)[]): Promise<Map<string, string>> {
  return avatarUrlsByOwnerId(client(), userIds);
}

export async function fetchRoster(agencyId: string): Promise<RosterGuard[]> {
  const sb = client();
  const { data, error } = await sb
    .from("agency_staff")
    .select(
      // Pay rate is a property of the guard, not the agency link — agency_staff
      // only carries the commission the agency takes on top.
      "commission_rate, personnel:personnel_id(id, user_id, display_name, city, shield_score, is_available, hourly_rate)",
    )
    .eq("agency_id", agencyId)
    .eq("is_active", true);

  if (error) throw error;

  const rows = ((data as any[] | null) ?? [])
    .map((row) => {
      const p = Array.isArray(row.personnel) ? row.personnel[0] : row.personnel;
      if (!p) return null;
      return {
        id: p.id,
        user_id: p.user_id ?? null,
        display_name: p.display_name ?? "Guard",
        city: p.city ?? null,
        avatar_url: null,
        shield_score: p.shield_score ?? null,
        hourly_rate: p.hourly_rate ?? null,
        is_available: p.is_available ?? null,
      } as RosterGuard;
    })
    .filter((g): g is RosterGuard => Boolean(g));

  const avatars = await avatarsByUserId(rows.map((r) => r.user_id));
  return rows.map((r) => ({ ...r, avatar_url: (r.user_id && avatars.get(r.user_id)) || null }));
}

export async function fetchInvitations(agencyId: string): Promise<AgencyInvitation[]> {
  const sb = client();
  const { data, error } = await sb
    .from("agency_invitations")
    .select("id, personnel_id, role, hourly_rate, status, created_at, expires_at, personnel:personnel_id(display_name, city, skills)")
    .eq("agency_id", agencyId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error && isMissingTable(error)) return [];

  return ((data as any[] | null) ?? []).map((r) => {
    const p = Array.isArray(r.personnel) ? r.personnel[0] : r.personnel;
    return {
      id: r.id,
      personnel_id: r.personnel_id,
      role: r.role,
      hourly_rate: r.hourly_rate,
      status: r.status,
      created_at: r.created_at,
      expires_at: r.expires_at ?? null,
      guardName: p?.display_name ?? null,
      city: p?.city ?? null,
      skills: Array.isArray(p?.skills) ? p.skills : [],
    };
  });
}

export async function cancelInvitation(invitationId: string): Promise<void> {
  const sb = client();
  const { error } = await sb.from("agency_invitations").delete().eq("id", invitationId).eq("status", "pending");
  if (error) throw new Error(error.message);
}

export type StaffDetail = {
  agencyStaffId: string | null;
  commissionRate: number | null;
  isActive: boolean;
  guard: RosterGuard | null;
  role: string | null;
  status: string | null;
  recentShifts: {
    id: string;
    event_name: string | null;
    scheduled_start: string | null;
    scheduled_end: string | null;
    status: string;
  }[];
};

/** A single roster guard: profile, their agency_staff terms, and recent work. */
export async function fetchStaffMember(agencyId: string, personnelId: string): Promise<StaffDetail> {
  const sb = client();
  const [personRes, staffRes, shiftRes] = await Promise.all([
    sb
      .from("personnel")
      .select("id, user_id, display_name, city, shield_score, is_available, hourly_rate")
      .eq("id", personnelId)
      .maybeSingle(),
    sb
      .from("agency_staff")
      .select("id, commission_rate, is_active")
      .eq("agency_id", agencyId)
      .eq("personnel_id", personnelId)
      .maybeSingle(),
    sb
      .from("shifts")
      .select("id, status, scheduled_start, scheduled_end, booking:bookings(event_name)")
      .eq("agency_id", agencyId)
      .eq("personnel_id", personnelId)
      .order("scheduled_start", { ascending: false })
      .limit(20),
  ]);

  if (personRes.error) throw personRes.error;

  const p = personRes.data as any;
  const staff = staffRes.data as any;

  const avatars = await avatarsByUserId([p?.user_id ?? null]);

  const guard: RosterGuard | null = p
    ? {
        id: p.id,
        user_id: p.user_id ?? null,
        display_name: p.display_name ?? "Guard",
        city: p.city ?? null,
        avatar_url: (p.user_id && avatars.get(p.user_id)) || null,
        shield_score: p.shield_score ?? null,
        hourly_rate: p.hourly_rate ?? null,
        is_available: p.is_available ?? null,
      }
    : null;

  const recentShifts = ((shiftRes.data as any[] | null) ?? []).map((s) => {
    const b = Array.isArray(s.booking) ? s.booking[0] : s.booking;
    return {
      id: s.id,
      event_name: b?.event_name ?? null,
      scheduled_start: s.scheduled_start,
      scheduled_end: s.scheduled_end,
      status: s.status,
    };
  });

  return {
    agencyStaffId: staff?.id ?? null,
    commissionRate: staff?.commission_rate != null ? Number(staff.commission_rate) : null,
    isActive: staff?.is_active !== false,
    guard,
    // agency_staff carries no role — the guard's role is per-shift, not per-agency.
    role: null,
    status: staff?.is_active === false ? "inactive" : "active",
    recentShifts,
  };
}

export async function updateStaffMember(
  agencyStaffId: string,
  updates: { is_active?: boolean; commission_rate?: number | null },
): Promise<void> {
  const sb = client();
  const { error } = await sb.from("agency_staff").update(updates).eq("id", agencyStaffId);
  if (error) throw new Error(error.message);
}

export async function removeStaffMember(agencyStaffId: string): Promise<void> {
  const sb = client();
  const { error } = await sb.from("agency_staff").delete().eq("id", agencyStaffId);
  if (error) throw new Error(error.message);
}

/** Search marketplace guards to invite. Excludes nobody server-side — the
 *  invite endpoint rejects duplicates, so this is a plain discovery search. */
export async function searchPersonnel(query: string, limit = 25): Promise<RosterGuard[]> {
  const sb = client();
  let q = sb
    .from("personnel")
    .select("id, user_id, display_name, city, shield_score, hourly_rate, is_available")
    .limit(limit);
  const term = query.trim();
  if (term) q = q.ilike("display_name", `%${term}%`);
  const { data, error } = await q.order("shield_score", { ascending: false });
  if (error) throw error;

  const rows = (data as any[] | null) ?? [];
  const avatars = await avatarsByUserId(rows.map((p) => p.user_id ?? null));

  return rows.map((p) => ({
    id: p.id,
    user_id: p.user_id ?? null,
    display_name: p.display_name ?? "Guard",
    city: p.city ?? null,
    avatar_url: (p.user_id && avatars.get(p.user_id)) || null,
    shield_score: p.shield_score ?? null,
    hourly_rate: p.hourly_rate ?? null,
    is_available: p.is_available ?? null,
  }));
}

// ── Find staff ────────────────────────────────────────────────────────────

/** A guard in the open network, as shown in the scouting directory. */
export type ScoutGuard = {
  id: string;
  name: string;
  city: string | null;
  phone: string | null;
  avatarUrl: string | null;
  skills: string[];
  shieldScore: number | null;
  hourlyRate: number | null;
  available: boolean;
  hasIntroVideo: boolean;
};

/**
 * The scouting directory: guards in the open network.
 *
 * Availability is returned rather than filtered on, because most guards never
 * touch the toggle and a directory that hides them is an empty directory. The
 * screen surfaces it as a filter instead. Pulled in one page and filtered on
 * device so it keeps responding in a venue's dead spots.
 */
export async function fetchNetworkGuards(limit = 200): Promise<ScoutGuard[]> {
  const sb = client();
  const { data, error } = await sb
    .from("personnel")
    .select(
      "id, user_id, display_name, city, phone, skills, shield_score, hourly_rate, is_available, intro_video_status",
    )
    .order("shield_score", { ascending: false })
    .limit(limit);

  if (error) throw error;

  const rows = (data as any[] | null) ?? [];
  const avatars = await avatarsByUserId(rows.map((p) => p.user_id ?? null));

  return rows.map((p) => ({
    id: p.id,
    name: p.display_name ?? "Guard",
    city: p.city ?? null,
    phone: p.phone ?? null,
    avatarUrl: (p.user_id && avatars.get(p.user_id)) || null,
    skills: Array.isArray(p.skills) ? p.skills.filter((s: unknown): s is string => typeof s === "string") : [],
    shieldScore: p.shield_score ?? null,
    hourlyRate: p.hourly_rate ?? null,
    available: p.is_available === true,
    hasIntroVideo: p.intro_video_status === "approved",
  }));
}

// ── Cover / instant fill ──────────────────────────────────────────────────

/** An unfilled shift the agency still needs somebody for. */
export type CoverGap = {
  shiftId: string;
  bookingId: string | null;
  eventName: string | null;
  siteLabel: string | null;
  role: string | null;
  hourlyRate: number | null;
  start: string | null;
  end: string | null;
};

/**
 * Every shift with nobody on it that has not already finished.
 *
 * Deliberately reaches 12 hours back rather than starting from now: a shift
 * that began two hours ago with no guard assigned is the most urgent gap there
 * is, not an expired one.
 */
export async function fetchCoverGaps(agencyId: string): Promise<CoverGap[]> {
  const sb = client();
  const shiftIds = await agencyScopedShiftIds(agencyId, hoursAgoIso(12));
  if (shiftIds.length === 0) return [];

  const { data } = await sb
    .from("shifts")
    .select(
      "id, booking_id, role, hourly_rate, scheduled_start, scheduled_end, status, booking:bookings(event_name, site_label, status)",
    )
    .in("id", shiftIds)
    .is("personnel_id", null)
    .neq("status", "cancelled")
    .gte("scheduled_end", new Date().toISOString())
    .order("scheduled_start", { ascending: true });

  const out: CoverGap[] = [];
  for (const s of (data as any[] | null) ?? []) {
    const b = Array.isArray(s.booking) ? s.booking[0] : s.booking;
    if (b?.status === "cancelled") continue;
    out.push({
      shiftId: s.id,
      bookingId: s.booking_id ?? null,
      eventName: b?.event_name ?? null,
      siteLabel: b?.site_label ?? null,
      role: s.role ?? null,
      hourlyRate: s.hourly_rate ?? null,
      start: s.scheduled_start ?? null,
      end: s.scheduled_end ?? null,
    });
  }
  return out;
}

/** A roster guard considered for a gap, with the reason they may not work. */
export type CoverCandidate = {
  personnelId: string;
  name: string;
  phone: string | null;
  city: string | null;
  avatarUrl: string | null;
  shieldScore: number | null;
  hourlyRate: number | null;
  markedAvailable: boolean;
  /** Set when they already have a shift overlapping the gap. */
  clash: { eventName: string | null; start: string | null } | null;
};

/**
 * Rank the agency's own roster against a gap's time window.
 *
 * Clashes are returned rather than filtered out — when you are ringing round at
 * 21:00 it matters whether somebody is unavailable because they are already on
 * another job (and where), or simply hasn't marked themselves available.
 */
export async function fetchCoverCandidates(
  agencyId: string,
  startIso: string,
  endIso: string,
): Promise<CoverCandidate[]> {
  const sb = client();

  const { data: staffRows, error: staffError } = await sb
    .from("agency_staff")
    .select(
      "commission_rate, personnel:personnel_id(id, user_id, display_name, phone, city, shield_score, is_available, hourly_rate)",
    )
    .eq("agency_id", agencyId)
    .eq("is_active", true);

  if (staffError) throw staffError;

  const candidates: CoverCandidate[] = [];
  const ownerByPersonnel = new Map<string, string>();
  for (const row of (staffRows as any[] | null) ?? []) {
    const p = Array.isArray(row.personnel) ? row.personnel[0] : row.personnel;
    if (!p?.id) continue;
    if (p.user_id) ownerByPersonnel.set(p.id, p.user_id);
    candidates.push({
      personnelId: p.id,
      name: p.display_name ?? "Guard",
      phone: p.phone ?? null,
      city: p.city ?? null,
      avatarUrl: null,
      shieldScore: p.shield_score ?? null,
      hourlyRate: p.hourly_rate ?? null,
      markedAvailable: p.is_available === true,
      clash: null,
    });
  }
  if (candidates.length === 0) return [];

  const avatars = await avatarsByUserId([...ownerByPersonnel.values()]);
  for (const c of candidates) {
    const owner = ownerByPersonnel.get(c.personnelId);
    c.avatarUrl = (owner && avatars.get(owner)) || null;
  }

  // Anything overlapping the window: starts before it ends, ends after it starts.
  const { data: clashRows } = await sb
    .from("shifts")
    .select("personnel_id, scheduled_start, booking:bookings(event_name)")
    .in(
      "personnel_id",
      candidates.map((c) => c.personnelId),
    )
    .not("status", "in", "(cancelled,checked_out)")
    .lt("scheduled_start", endIso)
    .gt("scheduled_end", startIso);

  const clashByPersonnel = new Map<string, { eventName: string | null; start: string | null }>();
  for (const row of (clashRows as any[] | null) ?? []) {
    if (!row.personnel_id || clashByPersonnel.has(row.personnel_id)) continue;
    const b = Array.isArray(row.booking) ? row.booking[0] : row.booking;
    clashByPersonnel.set(row.personnel_id, {
      eventName: b?.event_name ?? null,
      start: row.scheduled_start ?? null,
    });
  }

  for (const c of candidates) {
    c.clash = clashByPersonnel.get(c.personnelId) ?? null;
  }

  // Free first, then whoever has flagged themselves available, then by score.
  return candidates.sort((a, b) => {
    if (Boolean(a.clash) !== Boolean(b.clash)) return a.clash ? 1 : -1;
    if (a.markedAvailable !== b.markedAvailable) return a.markedAvailable ? -1 : 1;
    return (b.shieldScore ?? 0) - (a.shieldScore ?? 0);
  });
}

// ── Live ops ─────────────────────────────────────────────────────────────

export type LiveShift = AgencyShift & {
  event_name: string | null;
  site_label: string | null;
  booking_status: string | null;
};

/**
 * Shifts scheduled to run in the [now - 12h, now + 24h] window that are
 * assigned or on-site — the "who's working now" view. Scoped to bookings the
 * agency owns or staffs.
 */
export async function fetchLiveShifts(agencyId: string): Promise<LiveShift[]> {
  const sb = client();
  const shiftIds = await agencyScopedShiftIds(agencyId, hoursAgoIso(24));
  if (shiftIds.length === 0) return [];

  const upper = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const { data } = await sb
    .from("shifts")
    .select(
      "id, booking_id, personnel_id, role, hourly_rate, scheduled_start, scheduled_end, status, actual_start, actual_end, personnel:personnel_id(display_name), booking:bookings(event_name, site_label, status)",
    )
    .in("id", shiftIds)
    .lte("scheduled_start", upper)
    .not("personnel_id", "is", null)
    .order("scheduled_start", { ascending: true });

  return ((data as any[] | null) ?? []).map((s) => {
    const p = Array.isArray(s.personnel) ? s.personnel[0] : s.personnel;
    const b = Array.isArray(s.booking) ? s.booking[0] : s.booking;
    return {
      id: s.id,
      booking_id: s.booking_id,
      personnel_id: s.personnel_id,
      role: s.role,
      hourly_rate: s.hourly_rate,
      scheduled_start: s.scheduled_start,
      scheduled_end: s.scheduled_end,
      status: s.status,
      actual_start: s.actual_start,
      actual_end: s.actual_end,
      guardName: p?.display_name ?? null,
      guardUserId: p?.user_id ?? null,
      guardAvatarUrl: null,
      event_name: b?.event_name ?? null,
      site_label: b?.site_label ?? null,
      booking_status: b?.status ?? null,
    };
  });
}

/**
 * The on-site boundary for one booking, however it was configured.
 *
 * `polygon` is the drawn boundary (what agencies set via the web geofence
 * editor). When nothing was drawn we fall back to the check-in pin plus a
 * radius, mirroring the resolution order check-in itself uses so the map shows
 * the same area that actually gates attendance.
 */
export type BookingGeofence = {
  bookingId: string;
  eventName: string | null;
  siteLabel: string | null;
  /** Outer ring in [lng, lat] order, or null when only a pin+radius exists. */
  ring: [number, number][] | null;
  center: { lat: number; lng: number } | null;
  radiusMeters: number | null;
};

/** Same default the mobile check-in geofence uses when no polygon is drawn. */
export const DEFAULT_GEOFENCE_RADIUS_M = 100;

/**
 * Resolve geofences for the given bookings: drawn booking polygon → linked
 * saved-site polygon → check-in pin + radius. Tolerant of older schemas and of
 * environments where agencies cannot read venue_locations — a missing boundary
 * simply isn't drawn rather than breaking the map.
 */
export async function fetchBookingGeofences(
  bookingIds: string[],
): Promise<BookingGeofence[]> {
  if (bookingIds.length === 0) return [];
  const sb = client();

  const { data, error } = await sb
    .from("bookings")
    .select(
      "id, event_name, site_label, site_latitude, site_longitude, venue_location_id, site_geofence_polygon",
    )
    .in("id", bookingIds);

  if (error || !data) return [];

  const rows = data as {
    id: string;
    event_name: string | null;
    site_label: string | null;
    site_latitude: number | null;
    site_longitude: number | null;
    venue_location_id: string | null;
    site_geofence_polygon: unknown;
  }[];

  // Saved-site polygons for bookings with no override of their own.
  const locationIds = [
    ...new Set(
      rows
        .filter((r) => outerRing(r.site_geofence_polygon) === null && r.venue_location_id)
        .map((r) => r.venue_location_id as string),
    ),
  ];
  const savedSitePolygons = new Map<string, unknown>();
  if (locationIds.length > 0) {
    const locResp = await sb
      .from("venue_locations")
      .select("id, geofence_polygon")
      .in("id", locationIds);
    for (const loc of (locResp.data as { id: string; geofence_polygon: unknown }[] | null) ??
      []) {
      savedSitePolygons.set(loc.id, loc.geofence_polygon);
    }
  }

  const out: BookingGeofence[] = [];
  for (const row of rows) {
    const polygon =
      outerRing(row.site_geofence_polygon) !== null
        ? row.site_geofence_polygon
        : row.venue_location_id
          ? savedSitePolygons.get(row.venue_location_id)
          : null;

    const ring = outerRing(polygon);
    const centroid = ring ? polygonCentroid(polygon) : null;
    const pin =
      Number.isFinite(Number(row.site_latitude)) &&
      Number.isFinite(Number(row.site_longitude)) &&
      Number(row.site_latitude) !== 0 &&
      Number(row.site_longitude) !== 0
        ? { lat: Number(row.site_latitude), lng: Number(row.site_longitude) }
        : null;

    if (!ring && !pin) continue;

    out.push({
      bookingId: row.id,
      eventName: row.event_name,
      siteLabel: row.site_label,
      ring,
      center: centroid ?? pin,
      radiusMeters: ring ? null : DEFAULT_GEOFENCE_RADIUS_M,
    });
  }
  return out;
}

export type SosAlert = {
  id: string;
  shift_id: string | null;
  personnel_id: string | null;
  status: string | null;
  created_at: string | null;
  lat: number | null;
  lng: number | null;
  guardName: string | null;
};

export async function fetchActiveSosAlerts(agencyId: string): Promise<SosAlert[]> {
  const sb = client();
  const shiftIds = await agencyScopedShiftIds(agencyId, hoursAgoIso(48));
  if (shiftIds.length === 0) return [];

  const { data, error } = await sb
    .from("sos_alerts")
    .select("id, shift_id, personnel_id, status, created_at, lat, lng, personnel:personnel_id(display_name)")
    .in("shift_id", shiftIds)
    .neq("status", "resolved")
    .order("created_at", { ascending: false });

  if (error && isMissingTable(error)) return [];

  return ((data as any[] | null) ?? []).map((r) => {
    const p = Array.isArray(r.personnel) ? r.personnel[0] : r.personnel;
    return {
      id: r.id,
      shift_id: r.shift_id,
      personnel_id: r.personnel_id,
      status: r.status,
      created_at: r.created_at,
      lat: r.lat ?? null,
      lng: r.lng ?? null,
      guardName: p?.display_name ?? null,
    };
  });
}

// ── GPS tracking (port of src/lib/agency/gpsTrackingQueries.ts) ─────────────

export type ShiftGpsSummary = {
  shiftId: string;
  personnelId: string;
  guardName: string;
  eventName: string;
  eventDate: string;
  siteLabel: string | null;
  scheduledStart: string;
  scheduledEnd: string;
  shiftStatus: string;
  pointCount: number;
  lastRecordedAt: string | null;
  latestLat: number | null;
  latestLng: number | null;
};

export type GpsLogRow = {
  id: string;
  shift_id: string;
  personnel_id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  recorded_at: string;
};

async function agencyScopedShiftIds(agencyId: string, sinceIso: string): Promise<string[]> {
  const sb = client();
  const [created, staffed] = await Promise.all([
    sb.from("bookings").select("id").eq("agency_id", agencyId),
    sb.from("shifts").select("id, booking_id").eq("agency_id", agencyId),
  ]);

  const bookingIds = new Set<string>(((created.data as { id: string }[] | null) ?? []).map((b) => b.id));
  const staffedShiftIds: string[] = [];
  for (const row of (staffed.data as { id: string; booking_id: string | null }[] | null) ?? []) {
    staffedShiftIds.push(row.id);
    if (row.booking_id) bookingIds.add(row.booking_id);
  }
  if (bookingIds.size === 0 && staffedShiftIds.length === 0) return [];

  let q = sb.from("shifts").select("id").gte("scheduled_start", sinceIso);
  q = bookingIds.size > 0 ? q.in("booking_id", Array.from(bookingIds)) : q.in("id", staffedShiftIds);
  const { data } = await q;
  const ids = new Set<string>(staffedShiftIds);
  for (const s of (data as { id: string }[] | null) ?? []) ids.add(s.id);
  return Array.from(ids);
}

export async function fetchGpsSummaries(agencyId: string, sinceIso: string): Promise<ShiftGpsSummary[]> {
  const sb = client();
  const shiftIds = await agencyScopedShiftIds(agencyId, sinceIso);
  if (shiftIds.length === 0) return [];

  const { data: shifts } = await sb
    .from("shifts")
    .select(
      "id, status, scheduled_start, scheduled_end, personnel_id, personnel:personnel_id(id, display_name), booking:bookings(event_name, event_date, site_label)",
    )
    .in("id", shiftIds)
    .not("personnel_id", "is", null)
    .order("scheduled_start", { ascending: false });

  if (!shifts?.length) return [];

  const { data: gpsRows, error: gpsError } = await sb
    .from("shift_gps_log")
    .select("shift_id, personnel_id, lat, lng, recorded_at")
    .in("shift_id", shiftIds)
    .gte("recorded_at", sinceIso)
    .order("recorded_at", { ascending: false });

  if (gpsError && isMissingTable(gpsError)) return [];

  const byShift = new Map<string, { count: number; last: string; lat: number; lng: number }>();
  for (const row of (gpsRows as GpsLogRow[] | null) ?? []) {
    const cur = byShift.get(row.shift_id);
    if (cur) cur.count += 1;
    else byShift.set(row.shift_id, { count: 1, last: row.recorded_at, lat: row.lat, lng: row.lng });
  }

  return (shifts as any[]).map((s) => {
    const booking = Array.isArray(s.booking) ? s.booking[0] : s.booking;
    const personnel = Array.isArray(s.personnel) ? s.personnel[0] : s.personnel;
    const gps = byShift.get(s.id);
    return {
      shiftId: s.id,
      personnelId: s.personnel_id as string,
      guardName: personnel?.display_name ?? "Guard",
      eventName: booking?.event_name ?? "Shift",
      eventDate: booking?.event_date ?? "",
      siteLabel: booking?.site_label ?? null,
      scheduledStart: s.scheduled_start,
      scheduledEnd: s.scheduled_end,
      shiftStatus: s.status,
      pointCount: gps?.count ?? 0,
      lastRecordedAt: gps?.last ?? null,
      latestLat: gps?.lat ?? null,
      latestLng: gps?.lng ?? null,
    } satisfies ShiftGpsSummary;
  });
}

export type ShiftHeader = {
  bookingId: string | null;
  guardName: string | null;
  eventName: string | null;
  siteLabel: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  status: string | null;
};

export async function fetchShiftHeader(shiftId: string): Promise<ShiftHeader | null> {
  const sb = client();
  const { data } = await sb
    .from("shifts")
    .select(
      "status, scheduled_start, scheduled_end, booking_id, personnel:personnel_id(display_name), booking:bookings(event_name, site_label)",
    )
    .eq("id", shiftId)
    .maybeSingle();
  if (!data) return null;
  const p = Array.isArray((data as any).personnel) ? (data as any).personnel[0] : (data as any).personnel;
  const b = Array.isArray((data as any).booking) ? (data as any).booking[0] : (data as any).booking;
  return {
    bookingId: (data as any).booking_id ?? null,
    guardName: p?.display_name ?? null,
    eventName: b?.event_name ?? null,
    siteLabel: b?.site_label ?? null,
    scheduledStart: (data as any).scheduled_start ?? null,
    scheduledEnd: (data as any).scheduled_end ?? null,
    status: (data as any).status ?? null,
  };
}

export type SosDetail = {
  id: string;
  status: string | null;
  created_at: string | null;
  resolved_at: string | null;
  note: string | null;
  lat: number | null;
  lng: number | null;
  shift_id: string | null;
  booking_id: string | null;
  guardName: string | null;
  guardPhone: string | null;
  eventName: string | null;
  siteLabel: string | null;
  /** Most recent GPS fix from the shift trail, if fresher than the alert. */
  latestFix: { lat: number; lng: number; recorded_at: string } | null;
};

export async function fetchSosDetail(sosId: string): Promise<SosDetail | null> {
  const sb = client();
  const { data, error } = await sb
    .from("sos_alerts")
    .select(
      "id, status, created_at, resolved_at, note, lat, lng, shift_id, booking_id, personnel:personnel_id(display_name, phone), booking:bookings(event_name, site_label)",
    )
    .eq("id", sosId)
    .maybeSingle();
  if (error || !data) return null;

  const p = Array.isArray((data as any).personnel) ? (data as any).personnel[0] : (data as any).personnel;
  const b = Array.isArray((data as any).booking) ? (data as any).booking[0] : (data as any).booking;

  let latestFix: SosDetail["latestFix"] = null;
  const shiftId = (data as any).shift_id as string | null;
  if (shiftId) {
    const { data: gps } = await sb
      .from("shift_gps_log")
      .select("lat, lng, recorded_at")
      .eq("shift_id", shiftId)
      .order("recorded_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (gps) {
      latestFix = {
        lat: (gps as any).lat,
        lng: (gps as any).lng,
        recorded_at: (gps as any).recorded_at,
      };
    }
  }

  return {
    id: (data as any).id,
    status: (data as any).status ?? null,
    created_at: (data as any).created_at ?? null,
    resolved_at: (data as any).resolved_at ?? null,
    note: (data as any).note ?? null,
    lat: (data as any).lat ?? null,
    lng: (data as any).lng ?? null,
    shift_id: shiftId,
    booking_id: (data as any).booking_id ?? null,
    guardName: p?.display_name ?? null,
    guardPhone: p?.phone ?? null,
    eventName: b?.event_name ?? null,
    siteLabel: b?.site_label ?? null,
    latestFix,
  };
}

export async function fetchGpsTrail(shiftId: string, sinceIso: string): Promise<GpsLogRow[]> {
  const sb = client();
  const { data, error } = await sb
    .from("shift_gps_log")
    .select("id, shift_id, personnel_id, lat, lng, accuracy, recorded_at")
    .eq("shift_id", shiftId)
    .gte("recorded_at", sinceIso)
    .order("recorded_at", { ascending: true })
    .limit(2000);
  if (error && isMissingTable(error)) return [];
  return (data as GpsLogRow[] | null) ?? [];
}

export type GeofenceEventRow = {
  id: string;
  shift_id: string;
  personnel_id: string;
  geofence_id: string | null;
  event_type: "enter" | "exit";
  lat: number;
  lng: number;
  auto_action_taken: string | null;
  occurred_at: string;
};

/** Geofence enter/exit transitions for one shift (oldest first). */
export async function fetchGeofenceEvents(shiftId: string): Promise<GeofenceEventRow[]> {
  const sb = client();
  const { data, error } = await sb
    .from("geofence_events")
    .select(
      "id, shift_id, personnel_id, geofence_id, event_type, lat, lng, auto_action_taken, occurred_at",
    )
    .eq("shift_id", shiftId)
    .order("occurred_at", { ascending: true });
  if (error && isMissingTable(error)) return [];
  return (data as GeofenceEventRow[] | null) ?? [];
}

// ── Agency profile ───────────────────────────────────────────────────────

export type AgencyProfile = {
  id: string;
  name: string;
  city: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  description: string | null;
  default_commission_rate: number | null;
  is_rural: boolean | null;
  is_critical: boolean | null;
  is_verified: boolean | null;
  average_rating: number | null;
  total_staff: number | null;
};

export type SavedSite = {
  id: string;
  label: string;
  address_line1: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number;
  longitude: number;
  geofence_polygon: unknown;
};

export async function fetchAgencyProfile(agencyId: string): Promise<AgencyProfile | null> {
  const sb = client();
  const { data } = await sb
    .from("agencies")
    .select(
      "id, name, city, postcode, phone, email, website, description, default_commission_rate, is_rural, is_critical, is_verified, average_rating, total_staff",
    )
    .eq("id", agencyId)
    .maybeSingle();
  return (data as AgencyProfile | null) ?? null;
}

export async function updateAgencyProfile(
  agencyId: string,
  updates: Partial<
    Pick<
      AgencyProfile,
      | "name"
      | "city"
      | "postcode"
      | "phone"
      | "website"
      | "description"
      | "default_commission_rate"
      | "is_rural"
      | "is_critical"
    >
  >,
): Promise<{ error: string | null }> {
  const sb = client();
  const { error } = await sb
    .from("agencies")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", agencyId);
  return { error: error?.message ?? null };
}

export async function fetchSavedSites(agencyId: string): Promise<SavedSite[]> {
  const sb = client();
  const { data, error } = await sb
    .from("venue_locations")
    .select("id, label, address_line1, city, postcode, latitude, longitude, geofence_polygon")
    .eq("agency_id", agencyId)
    .order("label");
  if (error) throw error;
  return (data as SavedSite[] | null) ?? [];
}

export async function updateSavedSite(
  siteId: string,
  updates: Partial<Pick<SavedSite, "label" | "address_line1" | "city" | "postcode">>,
): Promise<void> {
  const sb = client();
  const { error } = await sb.from("venue_locations").update(updates).eq("id", siteId);
  if (error) throw new Error(error.message);
}

export async function deleteSavedSite(siteId: string): Promise<void> {
  const sb = client();
  const { error } = await sb.from("venue_locations").delete().eq("id", siteId);
  if (error) throw new Error(error.message);
}

export async function updateSavedSiteGeofence(siteId: string, polygon: unknown | null): Promise<void> {
  const sb = client();
  const { error } = await sb.from("venue_locations").update({ geofence_polygon: polygon }).eq("id", siteId);
  if (error) throw new Error(error.message);
}

// ── Quotes & invoices (read + status) ────────────────────────────────────────

export type AgencyInvoiceStatus = "draft" | "sent" | "paid" | "overdue";
export type AgencyQuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";

export type AgencyInvoice = {
  id: string;
  invoiceNumber: string;
  clientName: string;
  total: number;
  status: AgencyInvoiceStatus;
  issueDate: string;
  dueDate: string;
  requestedByVenue: boolean;
  bookingId: string | null;
};

export type AgencyQuote = {
  id: string;
  quoteNumber: string;
  clientName: string;
  eventName: string;
  status: AgencyQuoteStatus;
  validUntil: string;
  requestedByVenue: boolean;
  bookingId: string | null;
  lineTotal: number;
};

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export async function fetchAgencyInvoices(): Promise<AgencyInvoice[]> {
  const sb = client();
  const { data, error } = await sb
    .from("agency_invoices")
    .select("id, invoice_number, client_name, total, status, issue_date, due_date, requested_by_venue, booking_id")
    .order("issue_date", { ascending: false });
  if (error && isMissingTable(error)) return [];
  if (error) throw error;
  return ((data as any[] | null) ?? []).map((row) => ({
    id: row.id,
    invoiceNumber: row.invoice_number ?? "",
    clientName: row.client_name ?? "",
    total: num(row.total),
    status: (row.status ?? "draft") as AgencyInvoiceStatus,
    issueDate: row.issue_date ?? "",
    dueDate: row.due_date ?? "",
    requestedByVenue: Boolean(row.requested_by_venue),
    bookingId: row.booking_id ?? null,
  }));
}

export async function fetchAgencyQuotes(): Promise<AgencyQuote[]> {
  const sb = client();
  const { data, error } = await sb
    .from("agency_quotes")
    .select("id, quote_number, client_name, event_name, status, valid_until, requested_by_venue, booking_id, line_items")
    .order("created_at", { ascending: false });
  if (error && isMissingTable(error)) return [];
  if (error) throw error;
  return ((data as any[] | null) ?? []).map((row) => {
    const items = Array.isArray(row.line_items) ? row.line_items : [];
    const lineTotal = items.reduce(
      (sum: number, item: any) => sum + num(item.quantity) * num(item.hours) * num(item.rate),
      0,
    );
    return {
      id: row.id,
      quoteNumber: row.quote_number ?? "",
      clientName: row.client_name ?? "",
      eventName: row.event_name ?? "",
      status: (row.status ?? "draft") as AgencyQuoteStatus,
      validUntil: row.valid_until ?? "",
      requestedByVenue: Boolean(row.requested_by_venue),
      bookingId: row.booking_id ?? null,
      lineTotal,
    };
  });
}

export async function updateAgencyInvoiceStatus(id: string, status: AgencyInvoiceStatus): Promise<void> {
  const sb = client();
  const payload: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (status === "paid") payload.paid_date = new Date().toISOString().split("T")[0];
  const { error } = await sb.from("agency_invoices").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateAgencyQuoteStatus(id: string, status: AgencyQuoteStatus): Promise<void> {
  const sb = client();
  const { error } = await sb
    .from("agency_quotes")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// ── Notifications (attention inbox) ─────────────────────────────────────────

export async function fetchNotifications(userId: string, limit = 80): Promise<AgencyNotification[]> {
  const sb = client();
  const { data } = await sb
    .from("notifications")
    .select("id, type, title, body, is_read, created_at, data")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as AgencyNotification[] | null) ?? [];
}

export async function markNotificationRead(id: string): Promise<void> {
  const sb = client();
  await sb.from("notifications").update({ is_read: true }).eq("id", id);
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const sb = client();
  await sb.from("notifications").update({ is_read: true }).in("id", ids);
}

// ── Scheduler ───────────────────────────────────────────────────────────────

export type SchedulerShift = {
  id: string;
  personnel_id: string | null;
  role: string;
  hourly_rate: number;
  scheduled_start: string;
  scheduled_end: string;
  status: string;
};

export type SchedulerBooking = {
  id: string;
  event_name: string;
  event_date: string;
  start_time: string;
  end_time: string;
  self_managed: boolean | null;
  status: string;
  shifts: SchedulerShift[];
};

export type ShiftAssignmentRow = {
  shift_id: string;
  personnel_id: string;
  status: string;
  decline_reason: string | null;
};

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function fetchSchedulerBookings(agencyId: string): Promise<SchedulerBooking[]> {
  const sb = client();
  const today = new Date();
  const rangeStart = new Date(today);
  rangeStart.setDate(rangeStart.getDate() - 1);
  const rangeEnd = new Date(today);
  rangeEnd.setDate(rangeEnd.getDate() + 30);

  const { data, error } = await sb
    .from("bookings")
    .select(
      `id, event_name, event_date, start_time, end_time, self_managed, status,
       shifts ( id, personnel_id, role, hourly_rate, scheduled_start, scheduled_end, status )`,
    )
    .eq("agency_id", agencyId)
    .gte("event_date", toDateStr(rangeStart))
    .lte("event_date", toDateStr(rangeEnd))
    .order("event_date", { ascending: true });

  if (error) throw error;
  return ((data as SchedulerBooking[] | null) ?? []).map((b) => ({
    ...b,
    shifts: b.shifts ?? [],
  }));
}

export async function fetchShiftAssignments(shiftIds: string[]): Promise<Map<string, ShiftAssignmentRow[]>> {
  const map = new Map<string, ShiftAssignmentRow[]>();
  if (shiftIds.length === 0) return map;
  const sb = client();
  const { data, error } = await sb
    .from("shift_assignments")
    .select("shift_id, personnel_id, status, decline_reason")
    .in("shift_id", shiftIds);
  if (error && isMissingTable(error)) return map;
  for (const row of (data as ShiftAssignmentRow[] | null) ?? []) {
    const arr = map.get(row.shift_id) ?? [];
    arr.push(row);
    map.set(row.shift_id, arr);
  }
  return map;
}

// ── Incidents ───────────────────────────────────────────────────────────────

export type AgencyIncident = {
  id: string;
  reference: string;
  eventName: string;
  eventDate: string;
  reportedBy: string;
  occurredAt: string;
  type: string;
  severity: string;
  location: string;
  description: string;
  actionsTaken: string;
  policeInvolved: boolean;
  acknowledged: boolean;
};

export type AgencyPostShiftSummary = {
  id: string;
  created_at: string;
  personnel_name: string;
  total_incidents: number;
  summary_text: string | null;
  shift_notes: string | null;
  event_name: string;
  event_date: string;
};

export type PendingIncidentReport = {
  id: string;
  bookingId: string | null;
  eventName: string;
  date: string;
  staffName: string;
  requested: boolean;
};

export async function fetchAgencyPostShiftSummaries(): Promise<AgencyPostShiftSummary[]> {
  const sb = client();
  const { data, error } = await sb
    .from("post_shift_summaries")
    .select(`
      id, created_at, total_incidents, summary_text, shift_notes,
      personnel:personnel_id(display_name),
      shift:shift_id(booking:booking_id(event_name, event_date))
    `)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error && isMissingTable(error)) return [];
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
    };
  });
}

export async function fetchAgencyIncidents(): Promise<AgencyIncident[]> {
  const sb = client();
  const { data, error } = await sb
    .from("incidents")
    .select(`
      id, type, severity, description, actions_taken, occurred_at, created_at, acknowledged, police_involved,
      personnel:personnel_id(display_name),
      shift:shift_id(booking:booking_id(event_name, event_date, site_label, site_address_text))
    `)
    .order("occurred_at", { ascending: false })
    .limit(50);
  if (error && isMissingTable(error)) return [];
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
    };
  });
}

export async function fetchPendingIncidentReports(): Promise<PendingIncidentReport[]> {
  const sb = client();
  const { data, error } = await sb
    .from("shifts")
    .select(`
      id, booking_id, status, actual_start, scheduled_start, incident_report_requested,
      personnel:personnel_id(display_name),
      booking:booking_id(event_name, event_date)
    `)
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
      };
    });
}

export async function acknowledgeIncident(incidentId: string): Promise<void> {
  const sb = client();
  const { error } = await sb.from("incidents").update({ acknowledged: true }).eq("id", incidentId);
  if (error) throw new Error(error.message);
}

export async function requestIncidentReportForShift(input: {
  shiftId: string;
  bookingId: string | null;
  venueId?: string | null;
}): Promise<void> {
  const sb = client();
  const { data: auth } = await sb.auth.getUser();
  const userId = auth.user?.id ?? null;

  const { error } = await sb
    .from("shifts")
    .update({
      incident_report_requested: true,
      incident_report_requested_at: new Date().toISOString(),
      incident_report_requested_by: userId,
    })
    .eq("id", input.shiftId);
  if (error) throw error;

  if (!input.bookingId) return;

  const { data: chat } = await sb
    .from("group_chats")
    .select("id")
    .eq("booking_id", input.bookingId)
    .eq("chat_type", "mission_control")
    .maybeSingle();
  if (!chat) return;

  await sb.from("group_chat_messages").insert({
    group_chat_id: chat.id,
    sender_id: userId,
    content:
      "📋 **Incident Report Requested**\n\nPlease submit a post-shift incident report for this shift. Tap here to fill out the report.",
    message_type: "system",
    metadata: {
      type: "incident_report_request",
      shift_id: input.shiftId,
      venue_id: input.venueId ?? null,
      action: "request_incident_report",
    },
  });
  await sb.from("group_chats").update({ updated_at: new Date().toISOString() }).eq("id", chat.id);
}

// ── helpers ─────────────────────────────────────────────────────────────────

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}
