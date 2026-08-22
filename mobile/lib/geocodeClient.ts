import { fetchApi } from "./api";
import { supabase } from "./supabase";

export type GeocodeSuggestion = {
  id: string;
  label: string;
  placeName?: string;
};

export type GeocodeResult = {
  center: [number, number];
  placeName?: string;
  label?: string;
};

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (!supabase) return headers;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  return headers;
}

function newSessionId(): string {
  if (typeof globalThis.crypto !== "undefined" && "randomUUID" in globalThis.crypto) {
    return globalThis.crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function suggestPlaces(
  query: string,
  opts?: { session?: string; country?: string; types?: string },
): Promise<{ session: string; results: GeocodeSuggestion[] }> {
  const session = opts?.session || newSessionId();
  if (query.trim().length < 3) return { session, results: [] };

  const params = new URLSearchParams({ q: query.trim(), session });
  if (opts?.country) params.set("country", opts.country);
  if (opts?.types) params.set("types", opts.types);

  const res = await fetchApi(`/api/geocode/suggest?${params.toString()}`, {
    headers: await authHeaders(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || "Address lookup failed.");

  const results = (json.results || []).map((r: any) => ({
    id: String(r.mapbox_id || r.id || ""),
    label: String(r.place_name || r.label || r.text || ""),
    placeName: r.place_name,
  })).filter((r: GeocodeSuggestion) => r.id && r.label);

  return { session, results };
}

export async function retrievePlace(id: string, session: string): Promise<GeocodeResult> {
  const params = new URLSearchParams({ id, session });
  const res = await fetchApi(`/api/geocode/retrieve?${params.toString()}`, {
    headers: await authHeaders(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || "Could not resolve that address.");
  const result = json.result;
  if (!result?.center?.length) throw new Error("That place has no map coordinates.");
  return {
    center: result.center,
    placeName: result.place_name || result.label,
    label: result.label || result.place_name,
  };
}

export async function forwardGeocode(query: string, country = "GB"): Promise<GeocodeResult | null> {
  if (query.trim().length < 3) return null;
  const params = new URLSearchParams({ q: query.trim(), country });
  const res = await fetchApi(`/api/geocode/forward?${params.toString()}`, {
    headers: await authHeaders(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  const first = (json.results || [])[0];
  if (!first?.center?.length) return null;
  return {
    center: first.center,
    placeName: first.place_name || first.label,
    label: first.label,
  };
}
