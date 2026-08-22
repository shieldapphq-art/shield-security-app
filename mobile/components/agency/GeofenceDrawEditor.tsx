import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Mapbox, { MAP_STYLE, boundsFor } from "../../lib/mapbox";
import { colors, typography, spacing, radius } from "../../theme";
import {
  closeRing,
  isValidPolygon,
  outerRing,
  polygonAreaSqMeters,
  polygonCentroid,
  ringFromPoints,
  squarePolygonAround,
  type GeoJsonPolygon,
  type LngLat,
} from "../../lib/geo/polygon";

const MAX_REASONABLE_AREA_SQM = 5_000_000;
const DRAWN_COLOR = "#a78bfa";

type DrawFeature = GeoJSON.Feature<GeoJSON.Point>;

/**
 * Tap-to-draw geofence editor for React Native — mirrors web GeofenceEditor
 * without Mapbox GL Draw. Tap the map to place corners; finish when you have
 * at least three points.
 */
export function GeofenceDrawEditor({
  lat,
  lng,
  value,
  onChange,
  height = 300,
  disabled,
}: {
  lat: number;
  lng: number;
  value: GeoJsonPolygon | null;
  onChange: (polygon: GeoJsonPolygon | null) => void;
  height?: number;
  disabled?: boolean;
}) {
  const cameraRef = useRef<Mapbox.Camera>(null);
  const [drawing, setDrawing] = useState(false);
  const [draftPoints, setDraftPoints] = useState<LngLat[]>([]);

  const hasPin = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;
  const displayPolygon = drawing ? ringFromPoints(draftPoints) : value;
  const areaSqm = displayPolygon ? polygonAreaSqMeters(displayPolygon) : 0;
  const oversized = areaSqm > MAX_REASONABLE_AREA_SQM;

  const center = useMemo((): [number, number] => {
    const c = displayPolygon ? polygonCentroid(displayPolygon) : null;
    if (c) return [c.lng, c.lat];
    return [lng, lat];
  }, [displayPolygon, lat, lng]);

  const fit = useMemo(() => {
    const ring = outerRing(displayPolygon);
    const pts = ring ? ring.map(([x, y]) => ({ lat: y, lng: x })) : [{ lat, lng }];
    return boundsFor(pts);
  }, [displayPolygon, lat, lng]);

  useEffect(() => {
    if (!fit || drawing) return;
    cameraRef.current?.fitBounds(fit.ne, fit.sw, 48, 0);
  }, [fit, drawing]);

  const startDrawing = useCallback(() => {
    const ring = outerRing(value);
    const open = ring && ring.length > 1 ? ring.slice(0, -1) : [];
    setDraftPoints(open);
    setDrawing(true);
  }, [value]);

  const onMapPress = useCallback(
    (feature: DrawFeature) => {
      if (!drawing || disabled) return;
      const coords = feature.geometry?.coordinates;
      if (!coords || coords.length < 2) return;
      setDraftPoints((prev) => [...prev, [coords[0], coords[1]]]);
    },
    [drawing, disabled],
  );

  const undoPoint = () => setDraftPoints((prev) => prev.slice(0, -1));

  const finishDrawing = () => {
    const poly = ringFromPoints(draftPoints);
    if (!poly) {
      Alert.alert("Need more points", "Tap at least three corners around your site, then tap Finish.");
      return;
    }
    onChange(poly);
    setDrawing(false);
    setDraftPoints([]);
  };

  const cancelDrawing = () => {
    setDrawing(false);
    setDraftPoints([]);
  };

  const clearBoundary = () => {
    onChange(null);
    setDrawing(false);
    setDraftPoints([]);
  };

  const applyStarter = () => {
    const square = squarePolygonAround(lat, lng, 60);
    onChange(square);
    setDrawing(false);
    setDraftPoints([]);
  };

  const applyLarge = () => {
    const square = squarePolygonAround(lat, lng, 100);
    onChange(square);
    setDrawing(false);
    setDraftPoints([]);
  };

  const draftLine: GeoJSON.FeatureCollection | null = useMemo(() => {
    if (draftPoints.length < 2) return null;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: draftPoints },
        },
      ],
    };
  }, [draftPoints]);

  const polygonFeature: GeoJSON.FeatureCollection | null = useMemo(() => {
    const ring = outerRing(displayPolygon);
    if (!ring) return null;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: { type: "Polygon", coordinates: [closeRing(ring)] },
        },
      ],
    };
  }, [displayPolygon]);

  const vertexFeatures: GeoJSON.FeatureCollection | null = useMemo(() => {
    if (!drawing || draftPoints.length === 0) return null;
    return {
      type: "FeatureCollection",
      features: draftPoints.map((p, i) => ({
        type: "Feature" as const,
        properties: { index: i },
        geometry: { type: "Point" as const, coordinates: p },
      })),
    };
  }, [drawing, draftPoints]);

  if (!hasPin) {
    return (
      <View style={[styles.placeholder, { height }]}>
        <Text style={styles.placeholderText}>Set the check-in pin first, then draw the on-site boundary.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={[styles.mapBox, { height }]}>
        <Mapbox.MapView
          style={StyleSheet.absoluteFill}
          styleURL={MAP_STYLE}
          scrollEnabled={drawing}
          zoomEnabled={!drawing}
          rotateEnabled={false}
          pitchEnabled={false}
          gestureSettings={{ doubleTapToZoomInEnabled: !drawing, quickZoomEnabled: !drawing }}
          onPress={onMapPress}
        >
          <Mapbox.Camera
            ref={cameraRef}
            defaultSettings={{
              centerCoordinate: center,
              zoomLevel: fit ? 15.5 : 16,
            }}
          />

          {polygonFeature ? (
            <Mapbox.ShapeSource id="geofence-draw-poly" shape={polygonFeature}>
              <Mapbox.FillLayer id="geofence-draw-fill" style={{ fillColor: DRAWN_COLOR, fillOpacity: 0.18 }} />
              <Mapbox.LineLayer
                id="geofence-draw-line"
                style={{ lineColor: DRAWN_COLOR, lineWidth: 2.5, lineJoin: "round" }}
              />
            </Mapbox.ShapeSource>
          ) : null}

          {draftLine ? (
            <Mapbox.ShapeSource id="geofence-draft-line" shape={draftLine}>
              <Mapbox.LineLayer
                id="geofence-draft-line-layer"
                style={{ lineColor: colors.accent, lineWidth: 2, lineDasharray: [2, 2] }}
              />
            </Mapbox.ShapeSource>
          ) : null}

          {vertexFeatures ? (
            <Mapbox.ShapeSource id="geofence-vertices" shape={vertexFeatures}>
              <Mapbox.CircleLayer
                id="geofence-vertex-dots"
                style={{
                  circleRadius: 6,
                  circleColor: colors.accent,
                  circleStrokeWidth: 2,
                  circleStrokeColor: "#fff",
                }}
              />
            </Mapbox.ShapeSource>
          ) : null}

          <Mapbox.MarkerView coordinate={[lng, lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
            <View style={styles.pin} />
          </Mapbox.MarkerView>
        </Mapbox.MapView>

        <View style={styles.hintCard} pointerEvents="none">
          <Text style={styles.hintTitle}>On-site boundary</Text>
          <Text style={styles.hintBody}>
            {drawing
              ? `Tap corners around your site (${draftPoints.length} point${draftPoints.length === 1 ? "" : "s"}). Need at least 3 to finish.`
              : isValidPolygon(value)
                ? "Guards inside this zone count as on-site at check-in."
                : "Draw a custom shape or use a starter zone. Without one, a 100 m radius applies."}
          </Text>
          {oversized ? (
            <Text style={styles.warn}>
              Very large zone ({(areaSqm / 1_000_000).toFixed(1)} km²) — double-check it only covers your site.
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.toolbar}>
        {drawing ? (
          <>
            <ToolBtn label="Undo" onPress={undoPoint} disabled={draftPoints.length === 0 || disabled} />
            <ToolBtn label="Finish" onPress={finishDrawing} primary disabled={draftPoints.length < 3 || disabled} />
            <ToolBtn label="Cancel" onPress={cancelDrawing} disabled={disabled} />
          </>
        ) : (
          <>
            <ToolBtn label="Draw on map" onPress={startDrawing} primary disabled={disabled} />
            <ToolBtn label="~120 m" onPress={applyStarter} disabled={disabled} />
            <ToolBtn label="~200 m" onPress={applyLarge} disabled={disabled} />
            {isValidPolygon(value) ? (
              <ToolBtn label="Clear" onPress={clearBoundary} disabled={disabled} warn />
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

function ToolBtn({
  label,
  onPress,
  primary,
  warn,
  disabled,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  warn?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.toolBtn,
        primary && styles.toolBtnPrimary,
        warn && styles.toolBtnWarn,
        disabled && styles.toolBtnDisabled,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.toolBtnText, primary && styles.toolBtnTextPrimary, warn && styles.toolBtnTextWarn]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.sm },
  mapBox: { borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
  placeholder: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  placeholderText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  pin: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: "#fff",
  },
  hintCard: {
    position: "absolute",
    left: spacing.sm,
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: "rgba(15,15,20,0.82)",
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  hintTitle: { ...typography.caption, color: colors.text, fontWeight: "700" },
  hintBody: { ...typography.captionMuted, color: colors.textMuted, marginTop: 4, lineHeight: 16 },
  warn: { ...typography.captionMuted, color: colors.warning, marginTop: 6 },
  toolbar: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  toolBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  toolBtnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  toolBtnWarn: { borderColor: colors.error },
  toolBtnDisabled: { opacity: 0.45 },
  toolBtnText: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
  toolBtnTextPrimary: { color: colors.textInverse },
  toolBtnTextWarn: { color: colors.errorLight },
});
