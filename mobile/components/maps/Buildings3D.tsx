/**
 * Extruded 3D buildings for the dark map style. Renders real building
 * heights from Mapbox's composite source — visible from zoom 14 in, and
 * meant to be paired with a pitched camera (see MAP_3D_PITCH).
 */

import Mapbox from "../../lib/mapbox";

/** Camera tilt used when 3D mode is on. */
export const MAP_3D_PITCH = 55;

type Props = {
  /**
   * On satellite imagery the extrusions go lighter and more transparent so
   * the real rooftops stay readable underneath the volume.
   */
  onSatellite?: boolean;
};

export function Buildings3D({ onSatellite }: Props) {
  // Distinct key + id per variant so switching base style swaps the layer
  // out cleanly — updating an existing layer mid style-change makes the
  // native side throw "updateLayer" errors.
  const variant = onSatellite ? "sat" : "dark";
  return (
    <Mapbox.FillExtrusionLayer
      key={variant}
      id={`shield-3d-buildings-${variant}`}
      sourceID="composite"
      sourceLayerID="building"
      filter={["==", ["get", "extrude"], "true"]}
      minZoomLevel={14}
      maxZoomLevel={22}
      style={{
        fillExtrusionColor: onSatellite ? "#8a93a6" : "#39415a",
        // Grow buildings in as you cross zoom 14 so they don't pop.
        fillExtrusionHeight: [
          "interpolate",
          ["linear"],
          ["zoom"],
          14,
          0,
          14.6,
          ["get", "height"],
        ],
        fillExtrusionBase: [
          "interpolate",
          ["linear"],
          ["zoom"],
          14,
          0,
          14.6,
          ["get", "min_height"],
        ],
        fillExtrusionOpacity: onSatellite ? 0.45 : 0.85,
      }}
    />
  );
}
