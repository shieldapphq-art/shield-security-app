/** Validation for user-supplied geocoding query params, shared by the routes. */

/** Accepts "lng,lat" in standard Mapbox order. Returns "" if invalid. */
export function sanitiseProximity(raw: string | null): string {
  if (!raw) return "";
  const parts = raw.split(",").map((s) => s.trim());
  if (parts.length !== 2) return "";
  const lng = Number(parts[0]);
  const lat = Number(parts[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return "";
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return "";
  return `${lng},${lat}`;
}

/** Accepts comma-separated ISO 3166-1 alpha-2 codes, e.g. "gb" or "gb,lu,fr".
 *  Empty string means worldwide. */
export function sanitiseCountry(raw: string | null): string {
  if (!raw) return "";
  return raw
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter((c) => /^[a-z]{2}$/.test(c))
    .join(",");
}

/** Mapbox Search Box feature types we allow through the suggest API. */
const ALLOWED_GEOCODE_TYPES = new Set([
  "country",
  "region",
  "postcode",
  "district",
  "place",
  "locality",
  "neighborhood",
  "address",
  "street",
  "poi",
]);

/** Towns / cities for promote-area pickers — not streets or addresses. */
export const AREA_GEOCODE_TYPES = "place,locality,district";

/** Whitelist Mapbox `types` query values. Empty string = no filter (all types). */
export function sanitiseTypes(raw: string | null): string {
  if (!raw) return "";
  return raw
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => ALLOWED_GEOCODE_TYPES.has(t))
    .join(",");
}
