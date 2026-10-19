/**
 * Shift GPS audit helpers.
 *
 * Turns raw `shift_gps_log` rows + a site geofence into a client-ready evidence
 * pack: every ping flagged inside/outside the boundary, coverage summary, and
 * CSV exports an agency can hand to a client during an invoice dispute.
 *
 * Pure functions only (no Supabase) so they can run in the browser and be unit
 * tested. The query that feeds them lives in gpsTrackingQueries.ts.
 */

import {
  distanceToPolygonMeters,
  isValidPolygon,
  type LatLng,
} from "@/lib/geo/polygon";
import { distanceMeters } from "@/lib/geo/distance";

/** GPS jitter buffer: a point within this many metres of the fence counts as inside. */
export const AUDIT_GEOFENCE_TOLERANCE_M = 20;

export type AuditGpsPoint = {
  id: string;
  shift_id: string;
  personnel_id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  altitude: number | null;
  recorded_at: string;
};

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

/** Resolved on-site boundary for a shift (polygon preferred, pin+radius fallback). */
export type SiteGeofence = {
  /** GeoJSON Polygon or null when only a pin+radius exists. */
  polygon: unknown | null;
  center: LatLng | null;
  radiusMeters: number | null;
};

export type EnrichedGpsPoint = AuditGpsPoint & {
  /** true inside, false outside, null when no geofence is configured. */
  insideGeofence: boolean | null;
  /** Metres to the polygon edge (0 inside) or to the pin. Null when no geofence. */
  distanceMeters: number | null;
};

export type ShiftAuditSummary = {
  totalPoints: number;
  insideCount: number;
  outsideCount: number;
  /** 0-100, share of points inside the geofence (of points with a verdict). */
  insidePct: number | null;
  /** Seconds spent outside the geofence, estimated from ping gaps. */
  outsideSeconds: number;
  /** Seconds spent inside the geofence, estimated from ping gaps. */
  insideSeconds: number;
  firstSeen: string | null;
  lastSeen: string | null;
  enterCount: number;
  exitCount: number;
  hasGeofence: boolean;
};

/** Decide inside/outside for one point against the resolved site geofence. */
export function classifyPoint(
  point: Pick<AuditGpsPoint, "lat" | "lng" | "accuracy">,
  site: SiteGeofence,
): { inside: boolean | null; distanceMeters: number | null } {
  if (isValidPolygon(site.polygon)) {
    const d = distanceToPolygonMeters(point.lat, point.lng, site.polygon);
    const tolerance = Math.max(
      AUDIT_GEOFENCE_TOLERANCE_M,
      Number.isFinite(point.accuracy) ? Number(point.accuracy) : 0,
    );
    return { inside: d <= tolerance, distanceMeters: Math.round(d) };
  }

  if (
    site.center &&
    Number.isFinite(site.center.lat) &&
    Number.isFinite(site.center.lng) &&
    Number.isFinite(site.radiusMeters)
  ) {
    const d = distanceMeters(point.lat, point.lng, site.center.lat, site.center.lng);
    const tolerance = Math.max(
      0,
      Number.isFinite(point.accuracy) ? Number(point.accuracy) : 0,
    );
    return {
      inside: d <= (site.radiusMeters as number) + tolerance,
      distanceMeters: Math.round(d),
    };
  }

  return { inside: null, distanceMeters: null };
}

/** Attach inside/outside + distance to every point (expects chronological order). */
export function enrichPoints(
  points: AuditGpsPoint[],
  site: SiteGeofence,
): EnrichedGpsPoint[] {
  return points.map((p) => {
    const { inside, distanceMeters } = classifyPoint(p, site);
    return { ...p, insideGeofence: inside, distanceMeters };
  });
}

/**
 * Summary metrics. Time inside/outside is estimated by attributing the gap
 * before each point to that point's zone state (skips gaps > 15 min so a
 * paused/parked device doesn't inflate the number).
 */
export function summarizeAudit(
  points: EnrichedGpsPoint[],
  events: GeofenceEventRow[],
  site: SiteGeofence,
): ShiftAuditSummary {
  const MAX_GAP_SECONDS = 15 * 60;
  let insideCount = 0;
  let outsideCount = 0;
  let insideSeconds = 0;
  let outsideSeconds = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.insideGeofence === true) insideCount += 1;
    else if (p.insideGeofence === false) outsideCount += 1;

    if (i > 0 && p.insideGeofence != null) {
      const prev = points[i - 1];
      const gap =
        (new Date(p.recorded_at).getTime() - new Date(prev.recorded_at).getTime()) / 1000;
      if (gap > 0 && gap <= MAX_GAP_SECONDS) {
        if (p.insideGeofence) insideSeconds += gap;
        else outsideSeconds += gap;
      }
    }
  }

  const withVerdict = insideCount + outsideCount;

  return {
    totalPoints: points.length,
    insideCount,
    outsideCount,
    insidePct: withVerdict > 0 ? Math.round((insideCount / withVerdict) * 100) : null,
    outsideSeconds: Math.round(outsideSeconds),
    insideSeconds: Math.round(insideSeconds),
    firstSeen: points.length > 0 ? points[0].recorded_at : null,
    lastSeen: points.length > 0 ? points[points.length - 1].recorded_at : null,
    enterCount: events.filter((e) => e.event_type === "enter").length,
    exitCount: events.filter((e) => e.event_type === "exit").length,
    hasGeofence: isValidPolygon(site.polygon) || site.center != null,
  };
}

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per ping: full raw trail for a client-facing audit export. */
export function buildRawGpsCsv(points: EnrichedGpsPoint[]): string {
  const header = [
    "recorded_at_iso",
    "recorded_at_local",
    "lat",
    "lng",
    "accuracy_m",
    "speed",
    "heading",
    "altitude",
    "inside_geofence",
    "distance_m",
    "shift_id",
    "personnel_id",
  ];
  const lines = points.map((p) =>
    [
      p.recorded_at,
      new Date(p.recorded_at).toLocaleString("en-GB"),
      p.lat.toFixed(6),
      p.lng.toFixed(6),
      p.accuracy != null ? Math.round(p.accuracy) : "",
      p.speed ?? "",
      p.heading ?? "",
      p.altitude ?? "",
      p.insideGeofence == null ? "" : p.insideGeofence ? "inside" : "outside",
      p.distanceMeters ?? "",
      p.shift_id,
      p.personnel_id,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

/** Enter/exit transitions for the audit export. */
export function buildGeofenceEventsCsv(events: GeofenceEventRow[]): string {
  const header = [
    "occurred_at_iso",
    "occurred_at_local",
    "event_type",
    "lat",
    "lng",
    "auto_action",
    "geofence_id",
    "shift_id",
  ];
  const lines = events.map((e) =>
    [
      e.occurred_at,
      new Date(e.occurred_at).toLocaleString("en-GB"),
      e.event_type,
      e.lat.toFixed(6),
      e.lng.toFixed(6),
      e.auto_action_taken ?? "",
      e.geofence_id ?? "",
      e.shift_id,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

/** Trigger a browser download of a CSV string. */
export function downloadCsv(filename: string, csv: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Human-readable duration from seconds, e.g. "3h 12m" or "8m 30s". */
export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0m";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
