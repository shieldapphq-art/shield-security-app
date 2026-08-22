/**
 * Mapbox Search Box API helpers.
 *
 * The Geocoding v5 endpoint this replaced had effectively no POI coverage, so
 * searching a venue by name — the way anyone booking security actually thinks —
 * returned unrelated streets. "alexander stadium" produced roads in Bermuda
 * before it produced anything in Birmingham. Search Box resolves the venue
 * itself, which is the difference between a usable picker and a guessing game.
 *
 * The interactive flow is two calls: `suggest` returns candidates carrying a
 * mapbox_id but no coordinates, then `retrieve` resolves one id to a point.
 * Mapbox bills the retrieve, not the keystrokes, so a shared session token ties
 * them together. `forward` is the one-shot variant for "geocode this text I
 * already typed", where there is nothing to interact with.
 */

const SEARCHBOX = "https://api.mapbox.com/search/searchbox/v1";

/** Feature types that describe an area, not a point. Selecting one of these
 *  leaves the pin on a centroid, so callers surface it as approximate. */
const COARSE_FEATURE_TYPES = new Set([
  "postcode",
  "place",
  "locality",
  "neighborhood",
  "district",
  "region",
  "country",
]);

export type GeocodeResult = {
  id: string;
  /** Opaque Search Box handle. Pass to `retrieve` to resolve coordinates. */
  mapbox_id: string;
  place_name: string;
  /** [lng, lat]. Null from `suggest`, which never returns geometry. */
  center: [number, number] | null;
  address_line1: string;
  city: string;
  postcode: string;
  place_type: string;
  country_code: string;
  country_name: string;
  /** e.g. ["sports","stadium"]. Doubles as a quality signal — see rankResults. */
  poi_category: string[];
};

type ContextEntry = { name?: string; country_code?: string };
type SearchBoxContext = {
  country?: ContextEntry;
  region?: ContextEntry;
  postcode?: ContextEntry;
  district?: ContextEntry;
  place?: ContextEntry;
  locality?: ContextEntry;
  neighborhood?: ContextEntry;
  street?: ContextEntry;
  address?: ContextEntry & { address_number?: string; street_name?: string };
};

type SearchBoxProps = {
  name?: string;
  mapbox_id?: string;
  feature_type?: string;
  address?: string;
  full_address?: string;
  place_formatted?: string;
  context?: SearchBoxContext;
  poi_category?: string[];
  coordinates?: { longitude: number; latitude: number };
};

/** `suggest` returns bare objects; `retrieve` and `forward` return GeoJSON. */
type SearchBoxSuggestion = SearchBoxProps;
type SearchBoxFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: SearchBoxProps;
};

export function isCoarseFeatureType(featureType: string): boolean {
  return COARSE_FEATURE_TYPES.has(featureType);
}

/**
 * Mapbox treats `country=gb` as including British Overseas Territories, so a
 * UK-restricted search for "alexander stadium" still offered streets in
 * Bermuda. Filtering on the resolved country code keeps the list to the country
 * that was actually asked for. Results whose country Mapbox could not determine
 * are kept, since dropping them would lose valid places.
 */
export function filterByCountry(
  results: GeocodeResult[],
  country: string,
): GeocodeResult[] {
  if (!country) return results;
  const allowed = new Set(
    country
      .split(",")
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean),
  );
  if (allowed.size === 0) return results;
  return results.filter(
    (r) => !r.country_code || allowed.has(r.country_code),
  );
}

/**
 * A POI's name is the useful part ("Alexander Stadium") but on its own it is
 * ambiguous, so the formatted address is appended. Address features already
 * begin with their own name, hence the prefix check.
 */
function buildPlaceName(p: SearchBoxProps): string {
  const name = p.name?.trim() ?? "";
  const tail = (p.full_address || p.place_formatted || "").trim();
  if (!name) return tail;
  if (!tail) return name;
  if (tail.toLowerCase().startsWith(name.toLowerCase())) return tail;
  return `${name}, ${tail}`;
}

function buildAddressLine1(p: SearchBoxProps): string {
  const featureType = p.feature_type ?? "";
  const name = p.name?.trim() ?? "";

  // Postcodes are not an address line; leaving this blank keeps the caller's
  // own field empty rather than filling it with a postcode twice over.
  if (featureType === "postcode") return "";

  if (featureType === "address") {
    // `address` carries the house number, which `name` usually omits.
    return (p.address?.trim() || name).trim();
  }

  return name;
}

function parseProps(p: SearchBoxProps, center: [number, number] | null): GeocodeResult {
  const ctx = p.context ?? {};
  const mapboxId = p.mapbox_id ?? "";

  return {
    id: mapboxId || `${p.name ?? "result"}-${center?.join(",") ?? ""}`,
    mapbox_id: mapboxId,
    place_name: buildPlaceName(p),
    center,
    address_line1: buildAddressLine1(p),
    city: (ctx.place?.name || ctx.locality?.name || ctx.district?.name || "").trim(),
    // A postcode feature carries its value in `name`; context describes what
    // encloses it. Without this the value is blank exactly when it is the point
    // of the result.
    postcode: (
      ctx.postcode?.name ||
      (p.feature_type === "postcode" ? p.name : "") ||
      ""
    ).trim(),
    place_type: p.feature_type ?? "",
    country_code: (ctx.country?.country_code ?? "").toLowerCase(),
    country_name: (ctx.country?.name ?? "").trim(),
    poi_category: Array.isArray(p.poi_category) ? p.poi_category : [],
  };
}

/**
 * Mapbox's POI set includes holiday lets, which are named after the landmarks
 * they sit near ("Apartment close to Alexander Stadium"). Those matched the
 * query well enough to outrank the stadium itself. Real venues are categorised
 * and the listings are not, so category presence sorts them out. Sorting rather
 * than filtering keeps genuinely uncategorised places reachable, just lower.
 */
export function rankResults(
  results: GeocodeResult[],
  query?: string,
): GeocodeResult[] {
  const tier = (r: GeocodeResult): number => {
    if (isCoarseFeatureType(r.place_type)) return 2;
    if (r.place_type === "poi" && r.poi_category.length === 0) return 1;
    return 0;
  };

  // A town or postcode the user actually typed is a strong hint. Searching
  // "16-18 Horse Fair, Birmingham" otherwise led with a country fair in
  // Hampshire, which matched the words but not the place.
  const haystack = (query ?? "").toLowerCase();
  const affinity = (r: GeocodeResult): number => {
    if (!haystack) return 0;
    let score = 0;
    if (r.city && haystack.includes(r.city.toLowerCase())) score -= 1;
    if (r.postcode && haystack.includes(r.postcode.toLowerCase())) score -= 1;
    return score;
  };

  // Tier dominates, so affinity can reorder peers but never promote an area
  // above a precise point. Sort is stable, so Mapbox's relevance breaks ties.
  return [...results].sort(
    (a, b) => tier(a) - tier(b) || affinity(a) - affinity(b),
  );
}

function parseFeature(f: SearchBoxFeature): GeocodeResult {
  const coords = f.geometry?.coordinates;
  const center: [number, number] | null =
    Array.isArray(coords) && coords.length === 2 && coords.every(Number.isFinite)
      ? [coords[0], coords[1]]
      : null;
  return parseProps(f.properties ?? {}, center);
}

export function mapboxToken(): string | null {
  return (
    process.env.MAPBOX_ACCESS_TOKEN || process.env.NEXT_PUBLIC_MAPBOX_TOKEN || null
  );
}

type CommonParams = {
  token: string;
  country?: string;
  proximity?: string;
  limit?: number;
  /** Comma-separated Mapbox feature types, e.g. "place,locality,district". */
  types?: string;
};

function baseParams({ token, country, proximity, limit, types }: CommonParams): URLSearchParams {
  const params = new URLSearchParams({ access_token: token });
  if (limit) params.set("limit", String(limit));
  if (country) params.set("country", country);
  if (proximity) params.set("proximity", proximity);
  if (types) params.set("types", types);
  return params;
}

export async function searchBoxSuggest(
  q: string,
  session: string,
  opts: CommonParams,
): Promise<GeocodeResult[]> {
  const params = baseParams(opts);
  params.set("q", q);
  params.set("session_token", session);

  const res = await fetch(`${SEARCHBOX}/suggest?${params.toString()}`);
  if (!res.ok) throw new Error(`Search Box suggest failed (${res.status})`);

  const data = (await res.json()) as { suggestions?: SearchBoxSuggestion[] };
  return (data.suggestions ?? []).map((s) => parseProps(s, null));
}

export async function searchBoxRetrieve(
  mapboxId: string,
  session: string,
  token: string,
): Promise<GeocodeResult | null> {
  const params = new URLSearchParams({
    access_token: token,
    session_token: session,
  });

  const res = await fetch(
    `${SEARCHBOX}/retrieve/${encodeURIComponent(mapboxId)}?${params.toString()}`,
  );
  if (!res.ok) throw new Error(`Search Box retrieve failed (${res.status})`);

  const data = (await res.json()) as { features?: SearchBoxFeature[] };
  const first = data.features?.[0];
  return first ? parseFeature(first) : null;
}

export async function searchBoxForward(
  q: string,
  opts: CommonParams,
): Promise<GeocodeResult[]> {
  const params = baseParams(opts);
  params.set("q", q);

  const res = await fetch(`${SEARCHBOX}/forward?${params.toString()}`);
  if (!res.ok) throw new Error(`Search Box forward failed (${res.status})`);

  const data = (await res.json()) as { features?: SearchBoxFeature[] };
  return (data.features ?? []).map(parseFeature);
}
