/**
 * Mobile mirror of the web shift GPS audit helpers.
 *
 * Flags each ping inside/outside the site geofence and builds a raw CSV an
 * agency can share from their phone during an invoice dispute. Kept in sync
 * with src/lib/agency/gpsShiftAudit.ts.
 */

import {
  distanceMeters,
  distanceToPolygonMeters,
  isValidPolygon,
} from "../geo/polygon";
import type { GpsLogRow } from "./queries";
import type { BookingGeofence } from "./queries";

export const AUDIT_GEOFENCE_TOLERANCE_M = 20;

export type SiteGeofence = {
  polygon: unknown | null;
  center: { lat: number; lng: number } | null;
  radiusMeters: number | null;
};

export type EnrichedGpsPoint = GpsLogRow & {
  insideGeofence: boolean | null;
  distanceM: number | null;
};

export type AuditSummary = {
  totalPoints: number;
  insideCount: number;
  outsideCount: number;
  insidePct: number | null;
  outsideSeconds: number;
  firstSeen: string | null;
  lastSeen: string | null;
  hasGeofence: boolean;
};

/** Turn a resolved BookingGeofence into the shape the classifier expects. */
export function siteFromFence(fence: BookingGeofence | undefined): SiteGeofence {
  if (!fence) return { polygon: null, center: null, radiusMeters: null };
  if (fence.ring) {
    return {
      polygon: { type: "Polygon", coordinates: [fence.ring] },
      center: fence.center,
      radiusMeters: null,
    };
  }
  return { polygon: null, center: fence.center, radiusMeters: fence.radiusMeters };
}

export function classifyPoint(
  point: { lat: number; lng: number; accuracy: number | null },
  site: SiteGeofence,
): { inside: boolean | null; distanceM: number | null } {
  if (isValidPolygon(site.polygon)) {
    const d = distanceToPolygonMeters(point.lat, point.lng, site.polygon);
    const tolerance = Math.max(
      AUDIT_GEOFENCE_TOLERANCE_M,
      Number.isFinite(point.accuracy) ? Number(point.accuracy) : 0,
    );
    return { inside: d <= tolerance, distanceM: Math.round(d) };
  }
  if (
    site.center &&
    Number.isFinite(site.center.lat) &&
    Number.isFinite(site.center.lng) &&
    Number.isFinite(site.radiusMeters)
  ) {
    const d = distanceMeters(point.lat, point.lng, site.center.lat, site.center.lng);
    const tolerance = Math.max(0, Number.isFinite(point.accuracy) ? Number(point.accuracy) : 0);
    return { inside: d <= (site.radiusMeters as number) + tolerance, distanceM: Math.round(d) };
  }
  return { inside: null, distanceM: null };
}

export function enrichPoints(points: GpsLogRow[], site: SiteGeofence): EnrichedGpsPoint[] {
  return points.map((p) => {
    const { inside, distanceM } = classifyPoint(p, site);
    return { ...p, insideGeofence: inside, distanceM };
  });
}

export function summarizeAudit(points: EnrichedGpsPoint[]): AuditSummary {
  const MAX_GAP_SECONDS = 15 * 60;
  let insideCount = 0;
  let outsideCount = 0;
  let outsideSeconds = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.insideGeofence === true) insideCount += 1;
    else if (p.insideGeofence === false) outsideCount += 1;
    if (i > 0 && p.insideGeofence === false) {
      const prev = points[i - 1];
      const gap =
        (new Date(p.recorded_at).getTime() - new Date(prev.recorded_at).getTime()) / 1000;
      if (gap > 0 && gap <= MAX_GAP_SECONDS) outsideSeconds += gap;
    }
  }

  const withVerdict = insideCount + outsideCount;
  return {
    totalPoints: points.length,
    insideCount,
    outsideCount,
    insidePct: withVerdict > 0 ? Math.round((insideCount / withVerdict) * 100) : null,
    outsideSeconds: Math.round(outsideSeconds),
    firstSeen: points.length > 0 ? points[0].recorded_at : null,
    lastSeen: points.length > 0 ? points[points.length - 1].recorded_at : null,
    hasGeofence: withVerdict > 0,
  };
}

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildRawGpsCsv(points: EnrichedGpsPoint[]): string {
  const header = [
    "recorded_at_iso",
    "lat",
    "lng",
    "accuracy_m",
    "inside_geofence",
    "distance_m",
    "shift_id",
    "personnel_id",
  ];
  const lines = points.map((p) =>
    [
      p.recorded_at,
      p.lat.toFixed(6),
      p.lng.toFixed(6),
      p.accuracy != null ? Math.round(p.accuracy) : "",
      p.insideGeofence == null ? "" : p.insideGeofence ? "inside" : "outside",
      p.distanceM ?? "",
      p.shift_id,
      p.personnel_id,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0m";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
