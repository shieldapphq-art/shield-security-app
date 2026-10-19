import type { SupabaseClient } from "@supabase/supabase-js";
import { outerRing, polygonCentroid, type GeoJsonPolygon } from "@/lib/geo/polygon";
import type {
  AuditGpsPoint,
  GeofenceEventRow,
  SiteGeofence,
} from "@/lib/agency/gpsShiftAudit";

export type GpsLogRow = {
  id: string;
  shift_id: string;
  personnel_id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  recorded_at: string;
};

/** Default check-in radius used when no boundary polygon is drawn. */
export const DEFAULT_GEOFENCE_RADIUS_M = 100;

export type ShiftAuditMeta = {
  shiftId: string;
  personnelId: string | null;
  guardName: string;
  eventName: string;
  siteLabel: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  status: string;
  bookingId: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInGeofenceMode: string | null;
  checkInDistanceM: number | null;
  checkOutGeofenceMode: string | null;
  checkOutDistanceM: number | null;
};

export type ShiftGpsAudit = {
  meta: ShiftAuditMeta;
  points: AuditGpsPoint[];
  events: GeofenceEventRow[];
  site: SiteGeofence;
  sitePolygon: GeoJsonPolygon | null;
};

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

export async function getAgencyIdForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("agencies")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.id ?? null;
}

/** Booking ids owned by or staffed by this agency. */
export async function getAgencyScopedShiftIds(
  supabase: SupabaseClient,
  agencyId: string,
  sinceIso: string,
): Promise<string[]> {
  const [created, staffed] = await Promise.all([
    supabase.from("bookings").select("id").eq("agency_id", agencyId),
    supabase.from("shifts").select("id, booking_id").eq("agency_id", agencyId),
  ]);

  const bookingIds = new Set<string>(
    ((created.data as { id: string }[] | null) ?? []).map((b) => b.id),
  );

  const staffedShiftIds: string[] = [];
  for (const row of (staffed.data as { id: string; booking_id: string | null }[] | null) ?? []) {
    staffedShiftIds.push(row.id);
    if (row.booking_id) bookingIds.add(row.booking_id);
  }

  if (bookingIds.size === 0 && staffedShiftIds.length === 0) return [];

  let shiftQuery = supabase
    .from("shifts")
    .select("id")
    .gte("scheduled_start", sinceIso);

  if (bookingIds.size > 0) {
    shiftQuery = shiftQuery.in("booking_id", Array.from(bookingIds));
  } else {
    shiftQuery = shiftQuery.in("id", staffedShiftIds);
  }

  const { data: shifts } = await shiftQuery;
  const ids = new Set<string>(staffedShiftIds);
  for (const s of (shifts as { id: string }[] | null) ?? []) {
    ids.add(s.id);
  }
  return Array.from(ids);
}

export async function fetchAgencyShiftGpsSummaries(
  supabase: SupabaseClient,
  agencyId: string,
  sinceIso: string,
): Promise<ShiftGpsSummary[]> {
  const shiftIds = await getAgencyScopedShiftIds(supabase, agencyId, sinceIso);
  if (shiftIds.length === 0) return [];

  const { data: shifts, error: shiftsError } = await supabase
    .from("shifts")
    .select(
      `
      id,
      status,
      scheduled_start,
      scheduled_end,
      personnel_id,
      personnel:personnel_id ( id, display_name ),
      booking:bookings (
        event_name,
        event_date,
        site_label
      )
    `,
    )
    .in("id", shiftIds)
    .not("personnel_id", "is", null)
    .order("scheduled_start", { ascending: false });

  if (shiftsError || !shifts?.length) return [];

  const { data: gpsRows, error: gpsError } = await supabase
    .from("shift_gps_log")
    .select("shift_id, personnel_id, lat, lng, recorded_at")
    .in("shift_id", shiftIds)
    .gte("recorded_at", sinceIso)
    .order("recorded_at", { ascending: false });

  if (gpsError) {
    console.error("[gpsTracking] shift_gps_log query failed:", gpsError.message);
    return [];
  }

  const byShift = new Map<
    string,
    { count: number; last: string; lat: number; lng: number }
  >();
  for (const row of (gpsRows as GpsLogRow[] | null) ?? []) {
    if (byShift.has(row.shift_id)) {
      const cur = byShift.get(row.shift_id)!;
      cur.count += 1;
    } else {
      byShift.set(row.shift_id, {
        count: 1,
        last: row.recorded_at,
        lat: row.lat,
        lng: row.lng,
      });
    }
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

/**
 * Resolve the on-site boundary for a booking, mirroring the check-in gate:
 * drawn booking polygon → linked saved-site polygon → check-in pin + radius.
 */
async function resolveBookingGeofence(
  supabase: SupabaseClient,
  bookingId: string,
): Promise<{ site: SiteGeofence; polygon: GeoJsonPolygon | null }> {
  const empty = { site: { polygon: null, center: null, radiusMeters: null }, polygon: null };

  const { data: booking } = await supabase
    .from("bookings")
    .select(
      "id, site_latitude, site_longitude, venue_location_id, site_geofence_polygon",
    )
    .eq("id", bookingId)
    .maybeSingle();

  if (!booking) return empty;

  const row = booking as {
    site_latitude: number | null;
    site_longitude: number | null;
    venue_location_id: string | null;
    site_geofence_polygon: unknown;
  };

  let polygon: unknown = outerRing(row.site_geofence_polygon) ? row.site_geofence_polygon : null;

  if (!polygon && row.venue_location_id) {
    const { data: loc } = await supabase
      .from("venue_locations")
      .select("geofence_polygon")
      .eq("id", row.venue_location_id)
      .maybeSingle();
    const savedPolygon = (loc as { geofence_polygon?: unknown } | null)?.geofence_polygon;
    if (outerRing(savedPolygon)) polygon = savedPolygon;
  }

  const ring = outerRing(polygon);
  const centroid = ring ? polygonCentroid(polygon) : null;
  const pin =
    Number.isFinite(Number(row.site_latitude)) &&
    Number.isFinite(Number(row.site_longitude)) &&
    Number(row.site_latitude) !== 0 &&
    Number(row.site_longitude) !== 0
      ? { lat: Number(row.site_latitude), lng: Number(row.site_longitude) }
      : null;

  return {
    site: {
      polygon: ring ? (polygon as GeoJsonPolygon) : null,
      center: centroid ?? pin,
      radiusMeters: ring ? null : pin ? DEFAULT_GEOFENCE_RADIUS_M : null,
    },
    polygon: ring ? (polygon as GeoJsonPolygon) : null,
  };
}

/**
 * Full audit payload for a single shift: meta + all pings + geofence events +
 * resolved site boundary. Verifies the shift belongs to this agency (directly
 * or via the parent booking) before returning anything.
 */
export async function fetchShiftGpsAudit(
  supabase: SupabaseClient,
  agencyId: string,
  shiftId: string,
): Promise<ShiftGpsAudit | null> {
  // Core columns only — guaranteed to exist. The check-in/out audit columns are
  // fetched separately below so a database missing those migrations still works.
  const { data: shift, error } = await supabase
    .from("shifts")
    .select(
      `
      id,
      status,
      scheduled_start,
      scheduled_end,
      personnel_id,
      agency_id,
      booking_id,
      personnel:personnel_id ( id, display_name ),
      booking:bookings ( agency_id, event_name, site_label )
    `,
    )
    .eq("id", shiftId)
    .maybeSingle();

  if (error) {
    console.error("[gpsAudit] shift query failed:", error.message);
    return null;
  }
  if (!shift) {
    console.warn("[gpsAudit] no shift row for id (RLS or missing):", shiftId);
    return null;
  }

  const s = shift as any;
  const booking = Array.isArray(s.booking) ? s.booking[0] : s.booking;
  const personnel = Array.isArray(s.personnel) ? s.personnel[0] : s.personnel;

  const ownedByAgency = s.agency_id === agencyId || booking?.agency_id === agencyId;
  if (!ownedByAgency) {
    console.warn("[gpsAudit] shift not owned by agency", {
      shiftId,
      agencyId,
      shiftAgencyId: s.agency_id,
      bookingAgencyId: booking?.agency_id,
    });
    return null;
  }

  // Best-effort fetch of the check-in/out audit columns. Any missing column
  // makes PostgREST reject the whole select, so we tolerate failure here.
  type AuditCols = {
    check_in_at: string | null;
    check_out_at: string | null;
    check_in_geofence_mode: string | null;
    check_in_distance_m: number | null;
    check_out_geofence_mode: string | null;
    check_out_distance_m: number | null;
  };
  let auditCols: AuditCols | null = null;
  const auditRes = await supabase
    .from("shifts")
    .select(
      "check_in_at, check_out_at, check_in_geofence_mode, check_in_distance_m, check_out_geofence_mode, check_out_distance_m",
    )
    .eq("id", shiftId)
    .maybeSingle();
  if (!auditRes.error) auditCols = auditRes.data as unknown as AuditCols | null;

  const [pointsRes, eventsRes, geofence] = await Promise.all([
    supabase
      .from("shift_gps_log")
      .select(
        "id, shift_id, personnel_id, lat, lng, accuracy, speed, heading, altitude, recorded_at",
      )
      .eq("shift_id", shiftId)
      .order("recorded_at", { ascending: true })
      .limit(10000),
    supabase
      .from("geofence_events")
      .select(
        "id, shift_id, personnel_id, geofence_id, event_type, lat, lng, auto_action_taken, occurred_at",
      )
      .eq("shift_id", shiftId)
      .order("occurred_at", { ascending: true }),
    s.booking_id
      ? resolveBookingGeofence(supabase, s.booking_id)
      : Promise.resolve({ site: { polygon: null, center: null, radiusMeters: null }, polygon: null }),
  ]);

  const meta: ShiftAuditMeta = {
    shiftId: s.id,
    personnelId: s.personnel_id ?? null,
    guardName: personnel?.display_name ?? "Guard",
    eventName: booking?.event_name ?? "Shift",
    siteLabel: booking?.site_label ?? null,
    scheduledStart: s.scheduled_start ?? null,
    scheduledEnd: s.scheduled_end ?? null,
    status: s.status ?? "",
    bookingId: s.booking_id ?? null,
    checkInAt: auditCols?.check_in_at ?? null,
    checkOutAt: auditCols?.check_out_at ?? null,
    checkInGeofenceMode: auditCols?.check_in_geofence_mode ?? null,
    checkInDistanceM: auditCols?.check_in_distance_m ?? null,
    checkOutGeofenceMode: auditCols?.check_out_geofence_mode ?? null,
    checkOutDistanceM: auditCols?.check_out_distance_m ?? null,
  };

  return {
    meta,
    points: (pointsRes.data as AuditGpsPoint[] | null) ?? [],
    events: (eventsRes.data as GeofenceEventRow[] | null) ?? [],
    site: geofence.site,
    sitePolygon: geofence.polygon,
  };
}

export async function fetchPersonnelGpsHistory(
  supabase: SupabaseClient,
  agencyId: string,
  personnelId: string,
  sinceIso: string,
): Promise<{ logs: GpsLogRow[]; shifts: ShiftGpsSummary[] }> {
  const shiftIds = await getAgencyScopedShiftIds(supabase, agencyId, sinceIso);
  if (shiftIds.length === 0) return { logs: [], shifts: [] };

  const { data: personnelShifts } = await supabase
    .from("shifts")
    .select("id")
    .in("id", shiftIds)
    .eq("personnel_id", personnelId);

  const pShiftIds = ((personnelShifts as { id: string }[] | null) ?? []).map((s) => s.id);
  if (pShiftIds.length === 0) return { logs: [], shifts: [] };

  const { data: logs, error } = await supabase
    .from("shift_gps_log")
    .select("id, shift_id, personnel_id, lat, lng, accuracy, recorded_at")
    .in("shift_id", pShiftIds)
    .eq("personnel_id", personnelId)
    .gte("recorded_at", sinceIso)
    .order("recorded_at", { ascending: false })
    .limit(2000);

  if (error) {
    console.error("[gpsTracking] personnel history failed:", error.message);
    return { logs: [], shifts: [] };
  }

  const summaries = await fetchAgencyShiftGpsSummaries(supabase, agencyId, sinceIso);
  return {
    logs: (logs as GpsLogRow[]) ?? [],
    shifts: summaries.filter((s) => s.personnelId === personnelId),
  };
}
