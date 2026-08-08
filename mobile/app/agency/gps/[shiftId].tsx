import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Mapbox, { MAP_STYLE, MAP_STYLE_SATELLITE, boundsFor } from "../../../lib/mapbox";
import { MapStyleToggle, type MapStyleChoice } from "../../../components/maps/MapStyleToggle";
import { Buildings3D, MAP_3D_PITCH } from "../../../components/maps/Buildings3D";
import { GeofenceLayers, geofenceCoords } from "../../../components/maps/GeofenceLayers";
import { AGENCY_LIVE, backOr } from "../../../lib/navigation";
import { colors, typography, spacing, radius } from "../../../theme";
import {
  DEFAULT_GEOFENCE_RADIUS_M,
  fetchBookingGeofences,
  fetchGpsTrail,
  fetchShiftHeader,
  shiftStatusMeta,
  formatDateTime,
  formatTime,
  type BookingGeofence,
  type GpsLogRow,
  type ShiftHeader,
} from "../../../lib/agency";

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
  const [trail, setTrail] = useState<GpsLogRow[]>([]);
  const [fences, setFences] = useState<BookingGeofence[]>([]);
  const [mapStyle, setMapStyle] = useState<MapStyleChoice>("dark");
  const [threeD, setThreeD] = useState(false);
  const cameraRef = useRef<Mapbox.Camera | null>(null);

  const toggle3D = useCallback((next: boolean) => {
    setThreeD(next);
    cameraRef.current?.setCamera({
      pitch: next ? MAP_3D_PITCH : 0,
      animationDuration: 600,
    });
  }, []);

  const load = useCallback(async () => {
    if (!shiftId) return;
    // Look back 48h — enough to cover an overnight shift plus travel.
    const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const [h, t] = await Promise.all([fetchShiftHeader(shiftId), fetchGpsTrail(shiftId, since)]);
    setHeader(h);
    setTrail(t);
    setLoading(false);
    // The site boundary is what makes the trail readable — it shows whether the
    // guard stayed on site. Loaded after the trail so the map isn't held up.
    setFences(h?.bookingId ? await fetchBookingGeofences([h.bookingId]) : []);
  }, [shiftId]);

  useEffect(() => {
    load();
  }, [load]);

  // The boundary arrives after the map has mounted, so the initial camera
  // (trail only) can cut it off — widen the view once it lands.
  useEffect(() => {
    if (fences.length === 0) return;
    const b = boundsFor([
      ...trail.map((p) => ({ lat: p.lat, lng: p.lng })),
      ...geofenceCoords(fences),
    ]);
    if (b) cameraRef.current?.fitBounds(b.ne, b.sw, 40, 600);
  }, [fences, trail]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const latest = trail[trail.length - 1];
  const first = trail[0];
  // The site boundary counts towards the view, so a shift with no GPS still
  // shows where the job was.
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
                    geometry: {
                      type: "LineString",
                      coordinates: trail.map((p) => [p.lng, p.lat]),
                    },
                  }}
                >
                  <Mapbox.LineLayer
                    id="trailLine"
                    style={{ lineColor: colors.accent, lineWidth: 4, lineCap: "round", lineJoin: "round" }}
                  />
                </Mapbox.ShapeSource>
              )}
              {first && (
                <Mapbox.MarkerView coordinate={[first.lng, first.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                  <TrailDot color="#22c55e" label="Start" />
                </Mapbox.MarkerView>
              )}
              {latest && (
                <Mapbox.MarkerView coordinate={[latest.lng, latest.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                  <TrailDot color={colors.accent} label={formatTime(latest.recorded_at)} />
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
          </View>
        ) : (
          <View style={styles.emptyMap}>
            <Text style={styles.emptyMapIcon}>📡</Text>
            <Text style={styles.emptyText}>No GPS points recorded for this shift yet.</Text>
          </View>
        )}

        <View style={styles.statsRow}>
          <Stat label="Points" value={String(trail.length)} />
          <Stat label="First seen" value={first ? formatTime(first.recorded_at) : "—"} />
          <Stat label="Last seen" value={latest ? formatTime(latest.recorded_at) : "—"} />
        </View>

        {trail.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Recent points</Text>
            {[...trail]
              .reverse()
              .slice(0, 30)
              .map((p) => (
                <View key={p.id} style={styles.pointRow}>
                  <Text style={styles.pointTime}>{formatDateTime(p.recorded_at)}</Text>
                  <Text style={styles.pointCoord}>
                    {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                    {p.accuracy != null ? ` · ±${Math.round(p.accuracy)}m` : ""}
                  </Text>
                </View>
              ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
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
  map: { width: "100%", height: 280 },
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
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, alignItems: "center" },
  statValue: { ...typography.titleCard, color: colors.text },
  statLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1, paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.sm },
  pointRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  pointTime: { ...typography.caption, color: colors.textSecondary },
  pointCoord: { ...typography.caption, color: colors.textMuted },
});
