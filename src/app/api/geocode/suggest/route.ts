import { NextRequest, NextResponse } from "next/server";
import {
  filterByCountry,
  mapboxToken,
  rankResults,
  searchBoxSuggest,
  type GeocodeResult,
} from "@/lib/geocode/searchbox";
import { resolveQueryPostcode } from "@/lib/geocode/ukPostcode";
import { sanitiseCountry, sanitiseProximity, sanitiseTypes } from "@/lib/geocode/params";

/**
 * Autocomplete for the site / venue pickers.
 *
 * Results carry a `mapbox_id` but no coordinates — Search Box only returns
 * geometry from `retrieve`, which the client calls once the user commits to a
 * choice. That split is also how Mapbox bills it: keystrokes are free within a
 * session, the resolution is not. Callers that just need to geocode a string
 * they already have should use /api/geocode/forward instead.
 *
 * Query params:
 * - q: search text (required, min 3 chars)
 * - session: session token pairing suggest with retrieve (generated if absent)
 * - country: ISO 3166-1 alpha-2 code(s), comma-separated. Omit for worldwide.
 * - proximity: "lng,lat" to bias results near a point
 * - types: Mapbox feature types, e.g. "place,locality,district" for towns/cities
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

  const session =
    request.nextUrl.searchParams.get("session")?.trim() || crypto.randomUUID();
  const country = sanitiseCountry(request.nextUrl.searchParams.get("country"));
  const requestedProximity = sanitiseProximity(
    request.nextUrl.searchParams.get("proximity"),
  );
  const types = sanitiseTypes(request.nextUrl.searchParams.get("types"));
  const areasOnly = Boolean(types) && !types.split(",").some((t) =>
    ["address", "street", "poi"].includes(t),
  );

  // A postcode is resolved from ONS data because Mapbox places postcodes more
  // loosely than the thing people read off a job sheet, and because it gives
  // the following search a point to bias toward. Only fires once a complete
  // postcode is present, so it costs nothing on most keystrokes.
  // Skip for town/city-only searches — postcodes are not the target.
  const queryPostcode = areasOnly ? null : await resolveQueryPostcode(q);
  const proximity =
    requestedProximity ||
    (queryPostcode ? `${queryPostcode.hit.lng},${queryPostcode.hit.lat}` : "");

  const suggestions = await searchBoxSuggest(q, session, {
    token,
    country,
    proximity,
    limit: 8,
    ...(types ? { types } : {}),
  }).catch(() => null);

  if (suggestions === null && !queryPostcode) {
    return NextResponse.json(
      { error: "Address lookup failed. Try again in a moment." },
      { status: 502 },
    );
  }

  const results: GeocodeResult[] = [];
  const postcodeHit = queryPostcode?.isBare ? queryPostcode.hit : null;

  if (postcodeHit) {
    results.push({
      // Resolved locally, so there is no mapbox_id and no retrieve step; the
      // empty string is what tells the client the centre is already final.
      id: `ukpostcode-${postcodeHit.postcode}`,
      mapbox_id: "",
      place_name: [postcodeHit.postcode, postcodeHit.city, "United Kingdom"]
        .filter(Boolean)
        .join(", "),
      center: [postcodeHit.lng, postcodeHit.lat],
      address_line1: "",
      city: postcodeHit.city,
      postcode: postcodeHit.postcode,
      place_type: postcodeHit.precision === "postcode" ? "postcode" : "district",
      country_code: "gb",
      country_name: "United Kingdom",
      poi_category: [],
    });
  }

  const fromMapbox = filterByCountry(suggestions ?? [], country).filter((s) => {
    // Drop the duplicate when ONS already answered the same postcode.
    if (
      postcodeHit &&
      s.place_type === "postcode" &&
      s.postcode.toUpperCase() === postcodeHit.postcode.toUpperCase()
    ) {
      return false;
    }
    return true;
  });

  // The ONS match stays pinned; ranking only reorders what Mapbox returned.
  // For town/city searches, prefer places that match the typed name first.
  if (areasOnly) {
    const qLower = q.toLowerCase();
    results.push(
      ...[...fromMapbox].sort((a, b) => {
        const aName = (a.place_name.split(",")[0] || a.city || "").toLowerCase();
        const bName = (b.place_name.split(",")[0] || b.city || "").toLowerCase();
        const aExact = aName === qLower || aName.startsWith(qLower) ? 0 : 1;
        const bExact = bName === qLower || bName.startsWith(qLower) ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        // Prefer place > locality > district
        const weight = (t: string) =>
          t === "place" ? 0 : t === "locality" ? 1 : t === "district" ? 2 : 3;
        return weight(a.place_type) - weight(b.place_type);
      }),
    );
  } else {
    results.push(...rankResults(fromMapbox, q));
  }

  return NextResponse.json({ results, session });
}
