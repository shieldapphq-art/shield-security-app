import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import Mapbox, { MAP_STYLE, MAP_STYLE_SATELLITE, boundsFor } from "../../../lib/mapbox";
import { MapStyleToggle, type MapStyleChoice } from "../../../components/maps/MapStyleToggle";
import { Buildings3D, MAP_3D_PITCH } from "../../../components/maps/Buildings3D";
import { GeofenceLayers, geofenceCoords } from "../../../components/maps/GeofenceLayers";
import { AGENCY_LIVE, backOr } from "../../../lib/navigation";
import { colors, typography, spacing, radius } from "../../../theme";
import {
  DEFAULT_GEOFENCE_RADIUS_M,
  fetchBookingGeofences,
  fetchGeofenceEvents,
  fetchGpsTrail,
  fetchShiftHeader,
  shiftStatusMeta,
  formatDateTime,
  formatTime,
  type BookingGeofence,
  type GeofenceEventRow,
  type ShiftHeader,
} from "../../../lib/agency";
import {
  buildRawGpsCsv,
  enrichPoints,
  formatDuration,
  siteFromFence,
  summarizeAudit,
  type EnrichedGpsPoint,
} from "../../../lib/agency/gpsAudit";

const INSIDE_COLOR = "#22c55e";
const OUTSIDE_COLOR = "#f43f5e";

function TrailDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={dotStyles.wrap}>
      <View style={[dotStyles.dot, { backgroundColor: color }]} />
      <Text style={dotStyles.label}>{label}</Text>
    </View>
  );
}

const dotStyles = StyleSheet.create({
  wrap: { alignItems: "center" },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: "#fff" },
  label: {
    fontSize: 10,
    fontWeight: "700",
    color: "#fff",
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: "hidden",
    marginTop: 2,
  },
});

export default function GpsTracking() {
  const insets = useSafeAreaInsets();
  const { shiftId } = useLocalSearchParams<{ shiftId: string }>();
  const [loading, setLoading] = useState(true);
  const [header, setHeader] = useState<ShiftHeader | null>(null);
  const [trail, setTrail] = useState<EnrichedGpsPoint[]>([]);
  const [events, setEvents] = useState<GeofenceEventRow[]>([]);
  const [fences, setFences] = useState<BookingGeofence[]>([]);
  const [mapStyle, setMapStyle] = useState<MapStyleChoice>("dark");
  const [threeD, setThreeD] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const cameraRef = useRef<Mapbox.Camera | null>(null);

  const toggle3D = useCallback((next: boolean) => {
    setThreeD(next);
    cameraRef.current?.setCamera({ pitch: next ? MAP_3D_PITCH : 0, animationDuration: 600 });
  }, []);

  const load = useCallback(async () => {
    if (!shiftId) return;
    const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const [h, rawTrail, ev] = await Promise.all([
      fetchShiftHeader(shiftId),
      fetchGpsTrail(shiftId, since),
      fetchGeofenceEvents(shiftId),
    ]);
    setHeader(h);
    setEvents(ev);
    const fenceList = h?.bookingId ? await fetchBookingGeofences([h.bookingId]) : [];
    setFences(fenceList);
    const site = siteFromFence(fenceList[0]);
    setTrail(enrichPoints(rawTrail, site));
    setLoading(false);
  }, [shiftId]);

  useEffect(() => {
    load();
  }, [load]);

  // Clamp playhead when the trail changes.
  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, trail.length - 1)));
  }, [trail.length]);

  // Playback loop.
  useEffect(() => {
    if (!playing || trail.length < 2) return;
    const id = setInterval(() => {
      setIndex((i) => {
        if (i >= trail.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 400);
    return () => clearInterval(id);
  }, [playing, trail.length]);

  const setIndexFromX = useCallback(
    (x: number) => {
      if (trackWidth <= 0 || trail.length < 2) return;
      const ratio = Math.max(0, Math.min(1, x / trackWidth));
      setIndex(Math.round(ratio * (trail.length - 1)));
    },
    [trackWidth, trail.length],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          setPlaying(false);
          setIndexFromX(e.nativeEvent.locationX);
        },
        onPanResponderMove: (e) => setIndexFromX(e.nativeEvent.locationX),
      }),
    [setIndexFromX],
  );

  const summary = useMemo(() => summarizeAudit(trail), [trail]);

  const exportCsv = useCallback(async () => {
    if (trail.length === 0) return;
    setExporting(true);
    try {
      const csv = buildRawGpsCsv(trail);
      const file = new File(Paths.cache, `shield-gps-${shiftId?.slice(0, 8) ?? "shift"}-${Date.now()}.csv`);
      try {
        if (file.exists) file.delete();
      } catch {}
      file.create();
      file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: "text/csv",
          dialogTitle: "Export GPS audit",
          UTI: "public.comma-separated-values-text",
        });
      }
    } catch (e: any) {
      Alert.alert("Export failed", e?.message ?? "Could not export the GPS audit.");
    } finally {
      setExporting(false);
    }
  }, [trail, shiftId]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const current = trail[index];
  const first = trail[0];
  const last = trail[trail.length - 1];
  const bounds = boundsFor([
    ...trail.map((p) => ({ lat: p.lat, lng: p.lng })),
    ...geofenceCoords(fences),
  ]);
  const meta = header ? shiftStatusMeta(header.status ?? "") : null;
  const fenceLegend =
    fences.length === 0
      ? null
      : fences[0].ring
        ? "Violet area = site geofence"
        : `Dashed circle = ${DEFAULT_GEOFENCE_RADIUS_M}m check-in radius (no boundary drawn)`;

  const pointsFeature = {
    type: "FeatureCollection" as const,
    features: trail.map((p) => ({
      type: "Feature" as const,
      properties: {
        inside: p.insideGeofence === true ? 1 : p.insideGeofence === false ? 0 : -1,
      },
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
    })),
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: 48 }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_LIVE)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>

        <View style={styles.header}>
          <Text style={styles.title}>{header?.guardName ?? "Guard"}</Text>
          <Text style={styles.sub}>
            {header?.eventName ?? "Shift"}
            {header?.siteLabel ? ` · ${header.siteLabel}` : ""}
          </Text>
          {meta && (
            <View style={[styles.badge, { backgroundColor: meta.bg }]}>
              <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
            </View>
          )}
        </View>

        {bounds ? (
          <View style={styles.mapWrap}>
            <Mapbox.MapView
              style={styles.map}
              styleURL={mapStyle === "satellite" ? MAP_STYLE_SATELLITE : MAP_STYLE}
              scaleBarEnabled={false}
              compassEnabled={false}
              pitchEnabled={threeD}
            >
              <Mapbox.Camera
                ref={cameraRef}
                defaultSettings={{ bounds: { ne: bounds.ne, sw: bounds.sw, paddingTop: 40, paddingBottom: 40, paddingLeft: 40, paddingRight: 40 } }}
              />
              {threeD && <Buildings3D onSatellite={mapStyle === "satellite"} />}
              <GeofenceLayers fences={fences} />
              {trail.length > 1 && (
                <Mapbox.ShapeSource
                  id="trail"
                  shape={{
                    type: "Feature",
                    properties: {},
                    geometry: { type: "LineString", coordinates: trail.map((p) => [p.lng, p.lat]) },
                  }}
                >
                  <Mapbox.LineLayer
                    id="trailLine"
                    style={{ lineColor: colors.accent, lineWidth: 3, lineCap: "round", lineJoin: "round", lineOpacity: 0.5 }}
                  />
                </Mapbox.ShapeSource>
              )}
              <Mapbox.ShapeSource id="points" shape={pointsFeature}>
                <Mapbox.CircleLayer
                  id="pointDots"
                  style={{
                    circleRadius: 3.5,
                    circleColor: [
                      "match",
                      ["get", "inside"],
                      1,
                      INSIDE_COLOR,
                      0,
                      OUTSIDE_COLOR,
                      "#9ca3af",
                    ] as any,
                    circleOpacity: 0.75,
                  }}
                />
              </Mapbox.ShapeSource>
              {events.map((e) => (
                <Mapbox.MarkerView key={e.id} coordinate={[e.lng, e.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                  <View style={[styles.eventPin, { backgroundColor: e.event_type === "enter" ? INSIDE_COLOR : OUTSIDE_COLOR }]}>
                    <Text style={styles.eventPinText}>{e.event_type === "enter" ? "IN" : "EX"}</Text>
                  </View>
                </Mapbox.MarkerView>
              ))}
              {first && (
                <Mapbox.MarkerView coordinate={[first.lng, first.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                  <TrailDot color="#22c55e" label="Start" />
                </Mapbox.MarkerView>
              )}
              {current && (
                <Mapbox.MarkerView coordinate={[current.lng, current.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                  <TrailDot
                    color={current.insideGeofence === false ? OUTSIDE_COLOR : colors.accent}
                    label={formatTime(current.recorded_at)}
                  />
                </Mapbox.MarkerView>
              )}
            </Mapbox.MapView>
            <MapStyleToggle
              value={mapStyle}
              onChange={setMapStyle}
              threeD={threeD}
              onToggle3D={toggle3D}
              style={styles.styleToggle}
            />
            {fenceLegend && (
              <View style={styles.mapLegend}>
                <Text style={styles.mapLegendText}>{fenceLegend}</Text>
              </View>
            )}
            {current && current.insideGeofence != null && (
              <View
                style={[
                  styles.zoneBadge,
                  { backgroundColor: current.insideGeofence ? "rgba(34,197,94,0.9)" : "rgba(244,63,94,0.9)" },
                ]}
              >
                <Text style={styles.zoneBadgeText}>
                  {current.insideGeofence ? "Inside geofence" : "Outside geofence"}
                  {current.distanceM != null && !current.insideGeofence ? ` · ${current.distanceM}m` : ""}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.emptyMap}>
            <Text style={styles.emptyMapIcon}>📡</Text>
            <Text style={styles.emptyText}>No GPS points recorded for this shift yet.</Text>
          </View>
        )}

        {/* Playback controls */}
        {trail.length > 1 && (
          <View style={styles.player}>
            <TouchableOpacity
              onPress={() => {
                if (index >= trail.length - 1) setIndex(0);
                setPlaying((p) => !p);
              }}
              style={styles.playBtn}
            >
              <Text style={styles.playBtnText}>{playing ? "❚❚" : "▶"}</Text>
            </TouchableOpacity>
            <View style={styles.trackWrap}>
              <View
                style={styles.track}
                onLayout={(e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width)}
                {...panResponder.panHandlers}
              >
                <View style={styles.trackBg} />
                <View
                  style={[
                    styles.trackFill,
                    { width: trail.length > 1 ? `${(index / (trail.length - 1)) * 100}%` : "0%" },
                  ]}
                />
                <View
                  style={[
                    styles.trackThumb,
                    { left: trackWidth > 0 && trail.length > 1 ? (index / (trail.length - 1)) * trackWidth - 8 : -8 },
                  ]}
                />
              </View>
              <View style={styles.trackLabels}>
                <Text style={styles.trackLabel}>{current ? formatTime(current.recorded_at) : "—"}</Text>
                <Text style={styles.trackLabel}>
                  {index + 1}/{trail.length}
                </Text>
              </View>
            </View>
          </View>
        )}

        <View style={styles.statsRow}>
          <Stat label="Pings" value={String(summary.totalPoints)} />
          <Stat
            label="On-site"
            value={summary.insidePct != null ? `${summary.insidePct}%` : "—"}
            color={INSIDE_COLOR}
          />
          <Stat
            label="Time outside"
            value={formatDuration(summary.outsideSeconds)}
            color={summary.outsideSeconds > 0 ? OUTSIDE_COLOR : undefined}
          />
        </View>

        <TouchableOpacity style={styles.exportBtn} onPress={exportCsv} disabled={exporting || trail.length === 0}>
          {exporting ? (
            <ActivityIndicator size="small" color="#000" />
          ) : (
            <Text style={styles.exportBtnText}>↓ Export raw GPS CSV</Text>
          )}
        </TouchableOpacity>

        {events.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Geofence events</Text>
            {events.map((e) => (
              <View key={e.id} style={styles.eventRow}>
                <View style={[styles.eventTag, { backgroundColor: e.event_type === "enter" ? "rgba(34,197,94,0.15)" : "rgba(244,63,94,0.15)" }]}>
                  <Text style={[styles.eventTagText, { color: e.event_type === "enter" ? INSIDE_COLOR : OUTSIDE_COLOR }]}>
                    {e.event_type === "enter" ? "Entered" : "Left"}
                  </Text>
                </View>
                <Text style={styles.eventTime}>{formatDateTime(e.occurred_at)}</Text>
              </View>
            ))}
          </>
        )}

        {trail.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>All points ({trail.length})</Text>
            {[...trail].reverse().map((p) => (
              <View key={p.id} style={styles.pointRow}>
                <Text style={styles.pointTime}>{formatDateTime(p.recorded_at)}</Text>
                <View style={styles.pointRight}>
                  <Text style={styles.pointCoord}>
                    {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                    {p.accuracy != null ? ` · ±${Math.round(p.accuracy)}m` : ""}
                  </Text>
                  {p.insideGeofence != null && (
                    <Text style={[styles.pointZone, { color: p.insideGeofence ? INSIDE_COLOR : OUTSIDE_COLOR }]}>
                      {p.insideGeofence ? "Inside" : `Outside${p.distanceM != null ? ` ${p.distanceM}m` : ""}`}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, color ? { color } : null]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  back: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  link: { ...typography.label, color: colors.accent },
  header: { paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  title: { ...typography.display, fontSize: 24, color: colors.text },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 2 },
  badge: { alignSelf: "flex-start", marginTop: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  badgeText: { ...typography.captionMuted, fontWeight: "700" },
  mapWrap: { marginHorizontal: spacing.lg, borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
  map: { width: "100%", height: 300 },
  styleToggle: { position: "absolute", top: spacing.sm, right: spacing.sm },
  mapLegend: {
    position: "absolute",
    bottom: spacing.sm,
    left: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: "rgba(15, 20, 28, 0.9)",
  },
  mapLegendText: { fontSize: 10, color: colors.textMuted },
  zoneBadge: {
    position: "absolute",
    top: spacing.sm,
    left: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  zoneBadgeText: { fontSize: 11, fontWeight: "700", color: "#fff" },
  eventPin: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  eventPinText: { fontSize: 8, fontWeight: "800", color: "#fff" },
  emptyMap: {
    marginHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
  },
  emptyMapIcon: { fontSize: 32, marginBottom: spacing.sm },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  player: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  playBtnText: { fontSize: 16, fontWeight: "800", color: "#000" },
  trackWrap: { flex: 1 },
  track: { height: 24, justifyContent: "center" },
  trackBg: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderMuted,
  },
  trackFill: {
    position: "absolute",
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  trackThumb: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: colors.accent,
  },
  trackLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 },
  trackLabel: { fontSize: 10, color: colors.textMuted },
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, alignItems: "center" },
  statValue: { ...typography.titleCard, color: colors.text },
  statLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  exportBtn: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: "center",
  },
  exportBtnText: { ...typography.label, color: "#000", fontWeight: "700" },
  sectionTitle: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1, paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  eventRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  eventTag: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.full },
  eventTagText: { fontSize: 11, fontWeight: "700" },
  eventTime: { ...typography.caption, color: colors.textSecondary },
  pointRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  pointRight: { alignItems: "flex-end" },
  pointTime: { ...typography.caption, color: colors.textSecondary },
  pointCoord: { ...typography.caption, color: colors.textMuted },
  pointZone: { fontSize: 10, fontWeight: "700", marginTop: 1 },
});
