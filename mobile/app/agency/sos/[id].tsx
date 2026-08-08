/**
 * SOS response screen — the agency's "act now" view for a panic alert.
 * Shows the guard's last known position, one-tap call, and resolve.
 */

import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Mapbox, { MAP_STYLE, MAP_STYLE_SATELLITE } from "../../../lib/mapbox";
import { MapStyleToggle, type MapStyleChoice } from "../../../components/maps/MapStyleToggle";
import { Buildings3D, MAP_3D_PITCH } from "../../../components/maps/Buildings3D";
import { AGENCY_LIVE, backOr } from "../../../lib/navigation";
import { colors, typography, spacing, radius } from "../../../theme";
import { GeofenceLayers } from "../../../components/maps/GeofenceLayers";
import {
  fetchBookingGeofences,
  fetchSosDetail,
  resolveSosAlert,
  formatDateTime,
  formatTime,
  type BookingGeofence,
  type SosDetail,
} from "../../../lib/agency";

const REFRESH_MS = 10000;

export default function SosResponse() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<SosDetail | null>(null);
  const [fences, setFences] = useState<BookingGeofence[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  // SOS defaults to satellite — responders want the actual building layout.
  const [mapStyle, setMapStyle] = useState<MapStyleChoice>("satellite");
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
    if (!id) return;
    const d = await fetchSosDetail(id);
    setDetail(d);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  // Site boundary, so a responder can tell at a glance whether the guard is
  // inside the venue or out on the street. Keyed on the booking so the 10s
  // alert refresh doesn't refetch it.
  const bookingId = detail?.booking_id ?? null;
  useEffect(() => {
    if (!bookingId) return;
    let cancelled = false;
    fetchBookingGeofences([bookingId]).then((rows) => {
      if (!cancelled) setFences(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  const handleCall = () => {
    if (!detail?.guardPhone) {
      Alert.alert("No number", "This guard has no phone number on their profile.");
      return;
    }
    Linking.openURL(`tel:${detail.guardPhone}`).catch(() => {
      Alert.alert("Could not start call", detail.guardPhone ?? "");
    });
  };

  const handleResolve = () => {
    Alert.alert(
      "Resolve SOS",
      "Only resolve once you've made contact and confirmed the guard is safe.",
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Mark resolved",
          style: "destructive",
          onPress: async () => {
            setResolving(true);
            try {
              await resolveSosAlert(String(id));
              await load();
              Alert.alert("Resolved", "The SOS alert has been closed.");
            } catch (e: any) {
              Alert.alert("Error", e?.message || "Could not resolve the alert.");
            } finally {
              setResolving(false);
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!detail) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Alert not found or you don&apos;t have access to it.</Text>
        <TouchableOpacity onPress={() => backOr(AGENCY_LIVE)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const active = detail.status !== "resolved";
  // Prefer the freshest GPS fix from the shift trail over the position
  // captured when the alert was raised.
  const fix =
    detail.latestFix &&
    (!detail.created_at || new Date(detail.latestFix.recorded_at) >= new Date(detail.created_at))
      ? { lat: detail.latestFix.lat, lng: detail.latestFix.lng, at: detail.latestFix.recorded_at }
      : detail.lat != null && detail.lng != null
        ? { lat: detail.lat, lng: detail.lng, at: detail.created_at }
        : null;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + 48 }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_LIVE)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>

        <View style={[styles.banner, active ? styles.bannerActive : styles.bannerResolved]}>
          <Text style={styles.bannerIcon}>{active ? "🆘" : "✅"}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>
              {active ? "Active SOS" : "Resolved"} — {detail.guardName ?? "Guard"}
            </Text>
            <Text style={styles.bannerSub}>
              Raised {formatDateTime(detail.created_at)}
              {detail.eventName ? ` · ${detail.eventName}` : ""}
              {detail.siteLabel ? ` · ${detail.siteLabel}` : ""}
            </Text>
            {!active && detail.resolved_at ? (
              <Text style={styles.bannerSub}>Resolved {formatDateTime(detail.resolved_at)}</Text>
            ) : null}
          </View>
        </View>

        {detail.note ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteLabel}>GUARD&apos;S MESSAGE</Text>
            <Text style={styles.noteText}>{detail.note}</Text>
          </View>
        ) : null}

        {fix ? (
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
                defaultSettings={{ centerCoordinate: [fix.lng, fix.lat], zoomLevel: 16.5 }}
              />
              {threeD && <Buildings3D onSatellite={mapStyle === "satellite"} />}
              <GeofenceLayers fences={fences} />
              <Mapbox.MarkerView coordinate={[fix.lng, fix.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                <View style={styles.sosPinHalo}>
                  <View style={styles.sosPin} />
                </View>
              </Mapbox.MarkerView>
            </Mapbox.MapView>
            <MapStyleToggle
              value={mapStyle}
              onChange={setMapStyle}
              threeD={threeD}
              onToggle3D={toggle3D}
              style={styles.styleToggle}
            />
            <Text style={styles.fixCaption}>
              Last known position · {formatDateTime(fix.at)}
            </Text>
          </View>
        ) : (
          <View style={styles.emptyMap}>
            <Text style={styles.emptyText}>No location was captured for this alert.</Text>
          </View>
        )}

        <View style={styles.actions}>
          <TouchableOpacity style={[styles.actionBtn, styles.callBtn]} onPress={handleCall}>
            <Text style={styles.actionBtnText}>📞 Call {detail.guardName ?? "guard"}</Text>
          </TouchableOpacity>
          {detail.shift_id ? (
            <TouchableOpacity
              style={[styles.actionBtn, styles.trailBtn]}
              onPress={() => router.push(`/agency/gps/${detail.shift_id}` as never)}
            >
              <Text style={styles.actionBtnText}>📡 View GPS trail</Text>
            </TouchableOpacity>
          ) : null}
          {active ? (
            <TouchableOpacity
              style={[styles.actionBtn, styles.resolveBtn]}
              onPress={handleResolve}
              disabled={resolving}
            >
              {resolving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.actionBtnText}>✓ Mark resolved</Text>
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  back: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  link: { ...typography.label, color: colors.accent },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  bannerActive: { backgroundColor: "#450a0a", borderColor: "#ef4444" },
  bannerResolved: { backgroundColor: colors.surface, borderColor: colors.border },
  bannerIcon: { fontSize: 28 },
  bannerTitle: { ...typography.titleCard, color: colors.text },
  bannerSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  noteBox: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  noteLabel: { ...typography.caption, color: colors.textMuted, letterSpacing: 1, marginBottom: 4 },
  noteText: { ...typography.body, color: colors.text },
  mapWrap: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  map: { width: "100%", height: 300 },
  styleToggle: { position: "absolute", top: spacing.sm, right: spacing.sm },
  sosPinHalo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(239,68,68,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  sosPin: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#ef4444",
    borderWidth: 2,
    borderColor: "#fff",
  },
  fixCaption: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  emptyMap: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
  },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  actions: { marginHorizontal: spacing.lg, marginTop: spacing.lg, gap: spacing.sm },
  actionBtn: {
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  callBtn: { backgroundColor: "#16a34a" },
  trailBtn: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  resolveBtn: { backgroundColor: "#dc2626" },
  actionBtnText: { ...typography.label, color: "#fff" },
});
