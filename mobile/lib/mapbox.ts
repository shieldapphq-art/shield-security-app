/**
 * Mapbox bootstrap — import this instead of "@rnmapbox/maps" directly.
 *
 * Sets the public access token exactly once before any MapView renders and
 * centralises the style/camera conventions so every map in the app looks the
 * same. Mapbox uses [lng, lat] coordinate order everywhere — the helpers
 * here convert from our {lat, lng} shapes to avoid the classic swap bug.
 */

import Mapbox from "@rnmapbox/maps";

const token = process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? "";

let ready = false;
if (!ready) {
  Mapbox.setAccessToken(token);
  // No analytics pings from guards' phones.
  try {
    Mapbox.setTelemetryEnabled(false);
  } catch {
    // not fatal on platforms where this is unavailable
  }
  ready = true;
}

export default Mapbox;

/** Dark ops style used across the app. */
export const MAP_STYLE = Mapbox.StyleURL.Dark;

/** Aerial imagery with street/label overlay — for checking building layouts. */
export const MAP_STYLE_SATELLITE = Mapbox.StyleURL.SatelliteStreet;

export type LatLng = { lat: number; lng: number };

/** {lat,lng} → Mapbox [lng,lat]. */
export function toCoord(p: LatLng): [number, number] {
  return [p.lng, p.lat];
}

/**
 * North-east / south-west corners for Camera.fitBounds, padded slightly so
 * pins never sit on the exact edge of the viewport.
 */
export function boundsFor(points: LatLng[]): {
  ne: [number, number];
  sw: [number, number];
} | null {
  if (points.length === 0) return null;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const pad = 0.002;
  return {
    ne: [Math.max(...lngs) + pad, Math.max(...lats) + pad],
    sw: [Math.min(...lngs) - pad, Math.min(...lats) - pad],
  };
}
