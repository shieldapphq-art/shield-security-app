/**
 * Extra town/city centres a venue adds when the job site is rural — guards near
 * any of these areas (or the site pin) can receive shift shout-outs.
 */

export type PromoteArea = {
  label: string;
  latitude: number;
  longitude: number;
};

const MILES_TO_KM = 1.60934;

export function parsePromoteAreas(raw: unknown): PromoteArea[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const lat = Number(row.latitude);
      const lng = Number(row.longitude);
      const label = typeof row.label === "string" ? row.label.trim() : "";
      if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return { label, latitude: lat, longitude: lng };
    })
    .filter((a): a is PromoteArea => a !== null);
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type PromoteMatch = {
  inRange: boolean;
  /** Shortest distance to site or a promote area, in miles. */
  distanceMiles: number | null;
  /** Where the match came from — useful for push copy. */
  matchedFrom: "site" | "promote" | null;
  matchedLabel: string | null;
};

/**
 * True when the guard is within effective range of the site pin OR any promote
 * area. Uses the guard's max_travel_distance capped by searchRadiusMiles.
 */
export function guardPromoteReach(
  guardLat: number,
  guardLng: number,
  guardMaxTravelMiles: number,
  searchRadiusMiles: number,
  siteLat: number | null,
  siteLng: number | null,
  promoteAreas: PromoteArea[],
): PromoteMatch {
  const effectiveMaxMi = Math.min(
    searchRadiusMiles,
    guardMaxTravelMiles > 0 ? guardMaxTravelMiles : searchRadiusMiles,
  );
  const maxKm = effectiveMaxMi * MILES_TO_KM;

  let bestKm: number | null = null;
  let matchedFrom: "site" | "promote" | null = null;
  let matchedLabel: string | null = null;

  const consider = (lat: number, lng: number, from: "site" | "promote", label: string | null) => {
    const km = haversineKm(guardLat, guardLng, lat, lng);
    if (bestKm === null || km < bestKm) {
      bestKm = km;
      matchedFrom = from;
      matchedLabel = label;
    }
  };

  if (siteLat != null && siteLng != null && Number.isFinite(siteLat) && Number.isFinite(siteLng)) {
    consider(siteLat, siteLng, "site", null);
  }

  for (const area of promoteAreas) {
    consider(area.latitude, area.longitude, "promote", area.label);
  }

  if (bestKm === null) {
    return { inRange: false, distanceMiles: null, matchedFrom: null, matchedLabel: null };
  }

  const inRange = bestKm <= maxKm;
  return {
    inRange,
    distanceMiles: Math.round((bestKm / MILES_TO_KM) * 10) / 10,
    matchedFrom,
    matchedLabel,
  };
}
