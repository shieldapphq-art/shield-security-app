/**
 * On-site geofence overlay for the live map.
 *
 * Two visual states, because they mean different things operationally:
 *   - solid outline  = a boundary somebody actually drew for this site
 *   - dashed outline = no boundary drawn, so check-in falls back to the pin
 *                      plus a radius; the circle is that fallback area
 *
 * Fallback circles are converted to real polygons rather than drawn as
 * CircleLayers so they stay geographically accurate at every zoom level (a
 * CircleLayer radius is in screen pixels, which would lie about the area).
 */

import Mapbox from "../../lib/mapbox";
import type { BookingGeofence } from "../../lib/agency";

/**
 * Violet, deliberately not the teal accent: on the trail screen the accent is
 * the guard's route, and a boundary must never read as a path they walked.
 */
const DRAWN_COLOR = "#a78bfa";
/** Amber, matching the "due on site" pin — both mean "attention, not confirmed". */
const FALLBACK_COLOR = "#f97316";
const CIRCLE_STEPS = 64;

/** Approximate a metre radius around a point as a closed ring of [lng,lat]. */
function circleRing(
  center: { lat: number; lng: number },
  radiusMeters: number,
): [number, number][] {
  const latDeg = radiusMeters / 111_320;
  const lngDeg = radiusMeters / (111_320 * Math.cos((center.lat * Math.PI) / 180) || 1);
  const ring: [number, number][] = [];
  for (let i = 0; i <= CIRCLE_STEPS; i++) {
    const angle = (i / CIRCLE_STEPS) * 2 * Math.PI;
    ring.push([
      center.lng + lngDeg * Math.cos(angle),
      center.lat + latDeg * Math.sin(angle),
    ]);
  }
  return ring;
}

/** Closed ring as a GeoJSON polygon feature. */
function toFeature(ring: [number, number][], id: string): GeoJSON.Feature<GeoJSON.Polygon> {
  const closed =
    ring.length > 0 &&
    (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])
      ? [...ring, ring[0]]
      : ring;
  return {
    type: "Feature",
    id,
    properties: {},
    geometry: { type: "Polygon", coordinates: [closed] },
  };
}

/** Every point covered by these geofences, for camera fitting. */
export function geofenceCoords(fences: BookingGeofence[]): { lat: number; lng: number }[] {
  const out: { lat: number; lng: number }[] = [];
  for (const f of fences) {
    if (f.ring) {
      for (const [lng, lat] of f.ring) out.push({ lat, lng });
    } else if (f.center && f.radiusMeters) {
      for (const [lng, lat] of circleRing(f.center, f.radiusMeters)) out.push({ lat, lng });
    }
  }
  return out;
}

export function GeofenceLayers({ fences }: { fences: BookingGeofence[] }) {
  const drawn: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  const fallback: GeoJSON.Feature<GeoJSON.Polygon>[] = [];

  for (const f of fences) {
    if (f.ring) {
      drawn.push(toFeature(f.ring, f.bookingId));
    } else if (f.center && f.radiusMeters) {
      fallback.push(toFeature(circleRing(f.center, f.radiusMeters), f.bookingId));
    }
  }

  return (
    <>
      {drawn.length > 0 && (
        <Mapbox.ShapeSource
          id="geofence-drawn"
          shape={{ type: "FeatureCollection", features: drawn }}
        >
          <Mapbox.FillLayer
            id="geofence-drawn-fill"
            style={{ fillColor: DRAWN_COLOR, fillOpacity: 0.14 }}
          />
          <Mapbox.LineLayer
            id="geofence-drawn-line"
            style={{
              lineColor: DRAWN_COLOR,
              lineWidth: 2.5,
              lineOpacity: 0.9,
              lineJoin: "round",
            }}
          />
        </Mapbox.ShapeSource>
      )}

      {fallback.length > 0 && (
        <Mapbox.ShapeSource
          id="geofence-fallback"
          shape={{ type: "FeatureCollection", features: fallback }}
        >
          <Mapbox.FillLayer
            id="geofence-fallback-fill"
            style={{ fillColor: FALLBACK_COLOR, fillOpacity: 0.08 }}
          />
          <Mapbox.LineLayer
            id="geofence-fallback-line"
            style={{
              lineColor: FALLBACK_COLOR,
              lineWidth: 2,
              lineOpacity: 0.85,
              lineDasharray: [2, 2],
              lineJoin: "round",
            }}
          />
        </Mapbox.ShapeSource>
      )}
    </>
  );
}
