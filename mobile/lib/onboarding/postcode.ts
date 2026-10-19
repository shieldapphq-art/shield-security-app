/**
 * UK postcode → address lookup shared by every signup wizard (guard, venue,
 * agency) and the verification dashboard. Mirrors the Ideal Postcodes call the
 * verification flow already uses so we have one source of truth.
 */

export type PostcodeAddress = {
  line_1?: string;
  line_2?: string;
  post_town?: string;
  town_or_city?: string;
  postcode?: string;
  latitude?: number;
  longitude?: number;
};

export type PostcodeLookupResult =
  | { ok: true; addresses: PostcodeAddress[] }
  | { ok: false; message: string };

export async function lookupPostcode(postcode: string): Promise<PostcodeLookupResult> {
  const trimmed = postcode.trim().replace(/\s+/g, "").toUpperCase();
  if (!trimmed) {
    return { ok: false, message: "Please enter a postcode" };
  }
  try {
    const apiKey = process.env.EXPO_PUBLIC_IDEAL_POSTCODES_KEY || "ak_test";
    const res = await fetch(
      `https://api.ideal-postcodes.co.uk/v1/postcodes/${encodeURIComponent(trimmed)}?api_key=${apiKey}`,
    );
    const json = await res.json();
    if (json.result && json.result.length > 0) {
      return { ok: true, addresses: json.result as PostcodeAddress[] };
    }
    return { ok: false, message: "No addresses found for this postcode." };
  } catch {
    return { ok: false, message: "Could not look up postcode." };
  }
}
