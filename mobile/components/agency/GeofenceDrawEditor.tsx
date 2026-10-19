import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

/**
 * Mobile-friendly geofence editor.
 *
 * Drawing opens a full-screen map (avoids fighting the parent ScrollView),
 * places corners via a fixed crosshair + "Add corner" (no tap-vs-pan conflict),
 * and lets you drag vertices to fine-tune before confirming.
 */
export function GeofenceDrawEditor({
  lat,
  lng,
  value,
  onChange,
  height = 280,
  disabled,
}: {
  lat: number;
  lng: number;
  value: GeoJsonPolygon | null;
  onChange: (polygon: GeoJsonPolygon | null) => void;
  height?: number;
  disabled?: boolean;
}) {
  const [editorOpen, setEditorOpen] = useState(false);
  const hasPin = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;
  const areaSqm = value ? polygonAreaSqMeters(value) : 0;
  const oversized = areaSqm > MAX_REASONABLE_AREA_SQM;

  const previewCenter = useMemo((): [number, number] => {
    const c = value ? polygonCentroid(value) : null;
    if (c) return [c.lng, c.lat];
    return [lng, lat];
  }, [value, lat, lng]);

  const previewFit = useMemo(() => {
    const ring = outerRing(value);
    const pts = ring ? ring.map(([x, y]) => ({ lat: y, lng: x })) : [{ lat, lng }];
    return boundsFor(pts);
  }, [value, lat, lng]);

  const previewFeature: GeoJSON.FeatureCollection | null = useMemo(() => {
    const ring = outerRing(value);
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
  }, [value]);

  const previewCameraRef = useRef<Mapbox.Camera>(null);

  useEffect(() => {
    if (!previewFit) return;
    previewCameraRef.current?.fitBounds(previewFit.ne, previewFit.sw, 36, 0);
  }, [previewFit]);

  const applyStarter = (halfMeters: number) => {
    if (disabled || !hasPin) return;
    onChange(squarePolygonAround(lat, lng, halfMeters));
  };

  const clearBoundary = () => {
    if (disabled) return;
    onChange(null);
  };

  const openEditor = () => {
    if (disabled || !hasPin) return;
    setEditorOpen(true);
  };

  if (!hasPin) {
    return (
      <View style={[styles.placeholder, { height }]}>
        <Text style={styles.placeholderText}>
          Set the check-in pin first, then draw the on-site boundary.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.sectionLabel}>On-site boundary</Text>
      <Text style={styles.sectionHint}>
        Guards inside this zone count as on-site at check-in. Draw the building / site outline, or use a quick size.
      </Text>

      <View style={[styles.mapBox, { height }]}>
        <Mapbox.MapView
          style={StyleSheet.absoluteFill}
          styleURL={MAP_STYLE}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          attributionEnabled={false}
          logoEnabled={false}
          compassEnabled={false}
        >
          <Mapbox.Camera
            ref={previewCameraRef}
            defaultSettings={{
              centerCoordinate: previewCenter,
              zoomLevel: 16,
            }}
          />

          {previewFeature ? (
            <Mapbox.ShapeSource id="geofence-preview-poly" shape={previewFeature}>
              <Mapbox.FillLayer id="geofence-preview-fill" style={{ fillColor: DRAWN_COLOR, fillOpacity: 0.2 }} />
              <Mapbox.LineLayer
                id="geofence-preview-line"
                style={{ lineColor: DRAWN_COLOR, lineWidth: 2.5, lineJoin: "round" }}
              />
            </Mapbox.ShapeSource>
          ) : null}

          <Mapbox.MarkerView coordinate={[lng, lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
            <View style={styles.pin} />
          </Mapbox.MarkerView>
        </Mapbox.MapView>

        {!isValidPolygon(value) ? (
          <View style={styles.emptyOverlay} pointerEvents="none">
            <Text style={styles.emptyOverlayText}>No custom boundary yet</Text>
            <Text style={styles.emptyOverlaySub}>Without one, a 100 m radius applies</Text>
          </View>
        ) : null}
      </View>

      {oversized ? (
        <Text style={styles.warn}>
          Very large zone ({(areaSqm / 1_000_000).toFixed(1)} km²) — double-check it only covers your site.
        </Text>
      ) : null}

      <View style={styles.toolbar}>
        <ToolBtn
          label={isValidPolygon(value) ? "Edit on map" : "Draw on map"}
          onPress={openEditor}
          primary
          disabled={disabled}
        />
        <ToolBtn label="~120 m" onPress={() => applyStarter(60)} disabled={disabled} />
        <ToolBtn label="~200 m" onPress={() => applyStarter(100)} disabled={disabled} />
        {isValidPolygon(value) ? (
          <ToolBtn label="Clear" onPress={clearBoundary} disabled={disabled} warn />
        ) : null}
      </View>

      <GeofenceDrawModal
        visible={editorOpen}
        lat={lat}
        lng={lng}
        initial={value}
        onCancel={() => setEditorOpen(false)}
        onConfirm={(poly) => {
          onChange(poly);
          setEditorOpen(false);
        }}
      />
    </View>
  );
}

function GeofenceDrawModal({
  visible,
  lat,
  lng,
  initial,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  lat: number;
  lng: number;
  initial: GeoJsonPolygon | null;
  onCancel: () => void;
  onConfirm: (polygon: GeoJsonPolygon) => void;
}) {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<Mapbox.MapView>(null);
  const cameraRef = useRef<Mapbox.Camera>(null);
  const [points, setPoints] = useState<LngLat[]>([]);
  const [busy, setBusy] = useState(false);

  // Seed draft from existing polygon when the modal opens.
  useEffect(() => {
    if (!visible) return;
    const ring = outerRing(initial);
    const open = ring && ring.length > 1 ? ring.slice(0, -1) : [];
    setPoints(open);
    setBusy(false);
    // Fit camera after mount.
    requestAnimationFrame(() => {
      const fitPts =
        open.length > 0
          ? open.map(([x, y]) => ({ lat: y, lng: x }))
          : [{ lat, lng }];
      const fit = boundsFor(fitPts);
      if (fit) cameraRef.current?.fitBounds(fit.ne, fit.sw, 56, 250);
      else cameraRef.current?.setCamera({ centerCoordinate: [lng, lat], zoomLevel: 17, animationDuration: 250 });
    });
  }, [visible, initial, lat, lng]);

  const draftLine: GeoJSON.FeatureCollection | null = useMemo(() => {
    if (points.length < 2) return null;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: points },
        },
      ],
    };
  }, [points]);

  const polygonFeature: GeoJSON.FeatureCollection | null = useMemo(() => {
    const poly = ringFromPoints(points);
    const ring = outerRing(poly);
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
  }, [points]);

  const addCornerAtCenter = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const center = await mapRef.current?.getCenter();
      if (!center || center.length < 2) {
        Alert.alert("Couldn't read map", "Pan the map a little, then try again.");
        return;
      }
      const next: LngLat = [center[0], center[1]];
      setPoints((prev) => [...prev, next]);
    } catch {
      Alert.alert("Couldn't place corner", "Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const undoPoint = () => setPoints((prev) => prev.slice(0, -1));

  const onVertexDragEnd = (index: number, payload: { geometry?: { coordinates?: number[] } }) => {
    const coords = payload.geometry?.coordinates;
    if (!coords || coords.length < 2) return;
    setPoints((prev) => {
      const next = [...prev];
      next[index] = [coords[0], coords[1]];
      return next;
    });
  };

  const finish = () => {
    const poly = ringFromPoints(points);
    if (!poly) {
      Alert.alert("Need more corners", "Add at least 3 corners around your site, then tap Save boundary.");
      return;
    }
    onConfirm(poly);
  };

  const statusText =
    points.length === 0
      ? "Pan the map so the crosshair sits on a corner of your site, then tap Add corner."
      : points.length < 3
        ? `${points.length} corner${points.length === 1 ? "" : "s"} placed — need ${3 - points.length} more. Drag dots to adjust.`
        : `${points.length} corners — drag dots to fine-tune, then save.`;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onCancel}>
      <View style={[styles.modalRoot, { paddingTop: insets.top }]}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={onCancel} hitSlop={12} style={styles.modalHeaderBtn}>
            <Text style={styles.modalHeaderBtnText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.modalTitle}>Draw boundary</Text>
          <TouchableOpacity
            onPress={finish}
            hitSlop={12}
            style={styles.modalHeaderBtn}
            disabled={points.length < 3}
          >
            <Text style={[styles.modalHeaderSave, points.length < 3 && styles.modalHeaderSaveDisabled]}>Save</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.modalHint}>
          <Text style={styles.modalHintText}>{statusText}</Text>
        </View>

        <View style={styles.modalMap}>
          <Mapbox.MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            styleURL={MAP_STYLE}
            scrollEnabled
            zoomEnabled
            rotateEnabled={false}
            pitchEnabled={false}
            compassEnabled={false}
            gestureSettings={{
              doubleTapToZoomInEnabled: true,
              quickZoomEnabled: true,
              panEnabled: true,
              pinchPanEnabled: true,
            }}
          >
            <Mapbox.Camera
              ref={cameraRef}
              defaultSettings={{
                centerCoordinate: [lng, lat],
                zoomLevel: 17,
              }}
            />

            {polygonFeature ? (
              <Mapbox.ShapeSource id="geofence-draw-poly" shape={polygonFeature}>
                <Mapbox.FillLayer id="geofence-draw-fill" style={{ fillColor: DRAWN_COLOR, fillOpacity: 0.22 }} />
                <Mapbox.LineLayer
                  id="geofence-draw-line"
                  style={{ lineColor: DRAWN_COLOR, lineWidth: 3, lineJoin: "round" }}
                />
              </Mapbox.ShapeSource>
            ) : null}

            {draftLine && !polygonFeature ? (
              <Mapbox.ShapeSource id="geofence-draft-line" shape={draftLine}>
                <Mapbox.LineLayer
                  id="geofence-draft-line-layer"
                  style={{ lineColor: colors.accent, lineWidth: 2.5, lineDasharray: [2, 2] }}
                />
              </Mapbox.ShapeSource>
            ) : null}

            <Mapbox.MarkerView coordinate={[lng, lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
              <View style={styles.pinLarge}>
                <View style={styles.pinLargeDot} />
              </View>
            </Mapbox.MarkerView>

            {points.map((p, i) => (
              <Mapbox.PointAnnotation
                key={`vertex-${i}`}
                id={`vertex-${i}`}
                coordinate={p}
                draggable
                anchor={{ x: 0.5, y: 0.5 }}
                onDragEnd={(payload) => onVertexDragEnd(i, payload)}
              >
                <View style={styles.vertex}>
                  <Text style={styles.vertexNum}>{i + 1}</Text>
                </View>
              </Mapbox.PointAnnotation>
            ))}
          </Mapbox.MapView>

          {/* Fixed crosshair — place corners by panning the map under this */}
          <View style={styles.crosshair} pointerEvents="none">
            <View style={styles.crosshairH} />
            <View style={styles.crosshairV} />
            <View style={styles.crosshairDot} />
          </View>
        </View>

        <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <View style={styles.modalActions}>
            <ToolBtn label="Undo" onPress={undoPoint} disabled={points.length === 0} />
            <Pressable
              style={({ pressed }) => [
                styles.addCornerBtn,
                (busy || pressed) && { opacity: 0.85 },
              ]}
              onPress={() => void addCornerAtCenter()}
              disabled={busy}
            >
              <Text style={styles.addCornerBtnText}>{busy ? "Placing…" : "Add corner"}</Text>
            </Pressable>
            <ToolBtn
              label="Save"
              onPress={finish}
              primary
              disabled={points.length < 3}
            />
          </View>
          {Platform.OS === "ios" ? (
            <Text style={styles.modalTip}>Tip: drag the numbered dots to move a corner after placing it.</Text>
          ) : (
            <Text style={styles.modalTip}>Tip: long-press a numbered dot, then drag to move it.</Text>
          )}
        </View>
      </View>
    </Modal>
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
      activeOpacity={0.85}
    >
      <Text style={[styles.toolBtnText, primary && styles.toolBtnTextPrimary, warn && styles.toolBtnTextWarn]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.md },
  sectionLabel: { ...typography.body, color: colors.text, fontWeight: "700", marginBottom: 4 },
  sectionHint: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm, lineHeight: 18 },
  mapBox: {
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  placeholder: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    marginTop: spacing.sm,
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
  pinLarge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,212,170,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  pinLargeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: "#fff",
  },
  emptyOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(8,10,15,0.35)",
    padding: spacing.md,
  },
  emptyOverlayText: { ...typography.body, color: colors.text, fontWeight: "700" },
  emptyOverlaySub: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  warn: { ...typography.captionMuted, color: colors.warning, marginTop: spacing.sm },
  toolbar: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  toolBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minHeight: 40,
    justifyContent: "center",
  },
  toolBtnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  toolBtnWarn: { borderColor: colors.error },
  toolBtnDisabled: { opacity: 0.45 },
  toolBtnText: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
  toolBtnTextPrimary: { color: colors.textInverse },
  toolBtnTextWarn: { color: colors.errorLight },

  modalRoot: { flex: 1, backgroundColor: colors.background },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalHeaderBtn: { minWidth: 64 },
  modalHeaderBtnText: { ...typography.body, color: colors.textMuted, fontWeight: "600" },
  modalHeaderSave: { ...typography.body, color: colors.accent, fontWeight: "700", textAlign: "right" },
  modalHeaderSaveDisabled: { color: colors.textMuted, opacity: 0.5 },
  modalTitle: { ...typography.title, color: colors.text, fontSize: 17 },
  modalHint: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalHintText: { ...typography.bodySmall, color: colors.textSecondary, lineHeight: 20 },
  modalMap: { flex: 1, backgroundColor: colors.surface },
  crosshair: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  crosshairH: {
    position: "absolute",
    width: 28,
    height: 2,
    backgroundColor: colors.accent,
    borderRadius: 1,
  },
  crosshairV: {
    position: "absolute",
    width: 2,
    height: 28,
    backgroundColor: colors.accent,
    borderRadius: 1,
  },
  crosshairDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "rgba(0,212,170,0.35)",
    borderWidth: 2,
    borderColor: colors.accent,
  },
  vertex: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.accent,
    borderWidth: 3,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    // Slightly larger hit target for dragging
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  vertexNum: { color: "#000", fontWeight: "800", fontSize: 12 },
  modalFooter: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
    gap: spacing.sm,
  },
  modalActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  addCornerBtn: {
    flex: 1,
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
  },
  addCornerBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "800" },
  modalTip: { ...typography.caption, color: colors.textMuted, textAlign: "center" },
});
