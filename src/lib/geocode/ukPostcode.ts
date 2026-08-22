/**
 * UK postcode resolution via postcodes.io (ONS data, free, no key).
 *
 * Mapbox knows UK postcodes exist but places them loosely, and a postcode is
 * how most people identify a site over the phone. Resolving them against ONS
 * data means a valid postcode always produces a pin, even when the venue is
 * absent from Mapbox's POI set entirely.
 */

const API = "https://api.postcodes.io";

/** Full postcode, e.g. "B42 2LR" — optional space, case-insensitive. */
const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
/** Outward code only, e.g. "B42" or "SW1A". */
const OUTCODE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

export type UkPostcodeHit = {
  postcode: string;
  lat: number;
  lng: number;
  city: string;
  /** A full postcode locates a handful of addresses; an outcode is a district. */
  precision: "postcode" | "outcode";
};

/** Matches a full postcode anywhere within a longer string. */
const EMBEDDED_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;

export function looksLikeUkPostcode(q: string): boolean {
  const s = q.trim();
  return FULL_POSTCODE.test(s) || OUTCODE.test(s);
}

/**
 * Pulls the postcode out of a typed address like
 * "Walsall Road, Birmingham, B42 2LR".
 *
 * Mapbox ignores the postcode when matching a street name, so that query
 * returned Walsall Road at B42 1AA and B42 2LU — neighbouring stretches of the
 * right road, with the wrong postcode. Resolving the postcode separately gives
 * a point to bias the search toward, and something exact to fall back on.
 */
export function extractUkPostcode(q: string): string | null {
  const m = q.match(EMBEDDED_POSTCODE);
  return m ? m[0].toUpperCase().replace(/\s+/g, " ") : null;
}

function normalise(q: string): string {
  return q.trim().toUpperCase().replace(/\s+/g, " ");
}

export type QueryPostcode = {
  hit: UkPostcodeHit;
  /** The whole query was the postcode, so it is the answer rather than a hint. */
  isBare: boolean;
};

/**
 * Resolves whatever postcode a query implies, whether the query *is* a postcode
 * or merely contains one. Callers use `hit` as a proximity bias and, when
 * `isBare`, as the result itself.
 */
export async function resolveQueryPostcode(
  q: string,
): Promise<QueryPostcode | null> {
  const trimmed = q.trim();

  if (looksLikeUkPostcode(trimmed)) {
    const hit = await lookupUkPostcode(trimmed);
    return hit ? { hit, isBare: true } : null;
  }

  const embedded = extractUkPostcode(trimmed);
  if (!embedded) return null;
  const hit = await lookupUkPostcode(embedded);
  return hit ? { hit, isBare: false } : null;
}

export async function lookupUkPostcode(q: string): Promise<UkPostcodeHit | null> {
  const raw = normalise(q);

  try {
    if (FULL_POSTCODE.test(raw)) {
      const res = await fetch(`${API}/postcodes/${encodeURIComponent(raw)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        result?: {
          postcode?: string;
          latitude?: number;
          longitude?: number;
          admin_district?: string;
          admin_ward?: string;
        };
      };
      const r = data.result;
      if (!r || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) {
        return null;
      }
      return {
        postcode: r.postcode ?? raw,
        lat: r.latitude as number,
        lng: r.longitude as number,
        city: r.admin_district ?? "",
        precision: "postcode",
      };
    }

    if (OUTCODE.test(raw)) {
      const res = await fetch(`${API}/outcodes/${encodeURIComponent(raw)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        result?: {
          outcode?: string;
          latitude?: number;
          longitude?: number;
          admin_district?: string[];
        };
      };
      const r = data.result;
      if (!r || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) {
        return null;
      }
      return {
        postcode: r.outcode ?? raw,
        lat: r.latitude as number,
        lng: r.longitude as number,
        city: r.admin_district?.[0] ?? "",
        precision: "outcode",
      };
    }
  } catch {
    // Never let the enrichment break a search that Mapbox could still answer.
    return null;
  }

  return null;
}
