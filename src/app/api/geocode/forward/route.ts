import { NextRequest, NextResponse } from "next/server";
import {
  filterByCountry,
  mapboxToken,
  rankResults,
  searchBoxForward,
  type GeocodeResult,
} from "@/lib/geocode/searchbox";
import { resolveQueryPostcode } from "@/lib/geocode/ukPostcode";
import { sanitiseCountry, sanitiseProximity } from "@/lib/geocode/params";

/**
 * One-shot geocode: text in, coordinates out.
 *
 * For the "drop a pin from the address fields I typed" path, where there is no
 * dropdown to interact with. Interactive search should use /api/geocode/suggest
 * followed by /api/geocode/retrieve, which is cheaper per keystroke.
 *
 * Query params:
 * - q: search text (required, min 3 chars)
 * - country: ISO 3166-1 alpha-2 code(s), comma-separated. Omit for worldwide.
 * - proximity: "lng,lat" to bias results near a point
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 3) {
    return NextResponse.json({ results: [] as GeocodeResult[] });
  }

  const token = mapboxToken();
  if (!token) {
    return NextResponse.json(
      {
        error:
          "Geocoding is not configured. Add NEXT_PUBLIC_MAPBOX_TOKEN (or MAPBOX_ACCESS_TOKEN) in .env.local.",
      },
      { status: 503 },
    );
  }

  const country = sanitiseCountry(request.nextUrl.searchParams.get("country"));
  const requestedProximity = sanitiseProximity(
    request.nextUrl.searchParams.get("proximity"),
  );

  // Resolved first because a postcode in the query is the best available bias
  // for the search that follows.
  const queryPostcode = await resolveQueryPostcode(q);
  const proximity =
    requestedProximity ||
    (queryPostcode
      ? `${queryPostcode.hit.lng},${queryPostcode.hit.lat}`
      : "");

  const features = await searchBoxForward(q, {
    token,
    country,
    proximity,
    limit: 8,
  }).catch(() => null);

  if (features === null && !queryPostcode) {
    return NextResponse.json(
      { error: "Address lookup failed. Try again in a moment." },
      { status: 502 },
    );
  }

  const postcodeResult: GeocodeResult | null = queryPostcode
    ? {
        id: `ukpostcode-${queryPostcode.hit.postcode}`,
        mapbox_id: "",
        place_name: [
          queryPostcode.hit.postcode,
          queryPostcode.hit.city,
          "United Kingdom",
        ]
          .filter(Boolean)
          .join(", "),
        center: [queryPostcode.hit.lng, queryPostcode.hit.lat],
        address_line1: "",
        city: queryPostcode.hit.city,
        postcode: queryPostcode.hit.postcode,
        place_type:
          queryPostcode.hit.precision === "postcode" ? "postcode" : "district",
        country_code: "gb",
        country_name: "United Kingdom",
        poi_category: [],
      }
    : null;

  const typedPostcode = queryPostcode?.hit.postcode.toUpperCase() ?? "";
  const ranked = rankResults(
    filterByCountry(features ?? [], country).filter(
      (f) =>
        f.center &&
        // Mapbox's own postcode feature is redundant next to the ONS point.
        !(f.place_type === "postcode" && f.postcode.toUpperCase() === typedPostcode),
    ),
    q,
  );

  // Callers take results[0], so the ordering here decides the pin.
  let results: GeocodeResult[] = ranked;
  if (postcodeResult) {
    const someResultMatchesPostcode = ranked.some(
      (r) => r.postcode.toUpperCase() === typedPostcode,
    );
    // A long road spans several postcodes and Mapbox indexes each stretch
    // separately, so "Walsall Road … B42 2LR" kept resolving to B42 2LU — the
    // right road, the wrong end of it. When nothing honours the postcode that
    // was typed, the ONS point is the only answer that does.
    results =
      queryPostcode?.isBare || !someResultMatchesPostcode
        ? [postcodeResult, ...ranked]
        : [...ranked, postcodeResult];
  }

  return NextResponse.json({ results });
}
