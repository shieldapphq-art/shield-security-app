import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import Mapbox, { MAP_STYLE, boundsFor } from "../../lib/mapbox";
import { GeofenceLayers, geofenceCoords } from "../maps/GeofenceLayers";
import { GeofenceDrawEditor } from "./GeofenceDrawEditor";
import { fetchBookingGeofences, type BookingGeofence } from "../../lib/agency/queries";
import { updateBookingGeofence } from "../../lib/agency/api";
import { supabase } from "../../lib/supabase";
import { type GeoJsonPolygon, isValidPolygon, outerRing } from "../../lib/geo/polygon";
import { colors, typography, spacing, radius } from "../../theme";

/**
 * Geofence preview for agency booking detail. When editable, the draw editor
 * replaces the read-only mini map and saves via /api/bookings/[id]/geofence.
 */
export function BookingGeofencePreview({
  bookingId,
  height = 180,
  editable = false,
}: {
  bookingId: string;
  height?: number;
  editable?: boolean;
}) {
  const [fences, setFences] = useState<BookingGeofence[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editPolygon, setEditPolygon] = useState<GeoJsonPolygon | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const reload = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchBookingGeofences([bookingId])
      .then((rows) => {
        if (!cancelled) setFences(rows);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, refreshKey]);

  useEffect(() => {
    if (!editable || !supabase) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("bookings")
        .select("site_geofence_polygon, site_latitude, site_longitude")
        .eq("id", bookingId)
        .maybeSingle();
      if (cancelled || !data) return;
      const row = data as {
        site_geofence_polygon: unknown;
        site_latitude: number | null;
        site_longitude: number | null;
      };
      const ring = outerRing(row.site_geofence_polygon);
      setEditPolygon(ring ? { type: "Polygon", coordinates: [ring] } : null);
      const lat = Number(row.site_latitude);
      const lng = Number(row.site_longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
        setPin({ lat, lng });
      } else {
        setPin(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookingId, editable, refreshKey]);

  const saveBoundary = async (polygon: GeoJsonPolygon | null) => {
    setEditPolygon(polygon);
    setSaving(true);
    try {
      await updateBookingGeofence(bookingId, polygon);
      reload();
    } catch (e) {
      Alert.alert("Couldn't save boundary", e instanceof Error ? e.message : "Please try again.");
      reload();
    } finally {
      setSaving(false);
    }
  };

  const fence = fences[0];
  const hasPolygon = Boolean(fence?.ring);
  const coords = geofenceCoords(fences);
  const pinCoords = fence?.center ? [fence.center] : [];
  const fit = boundsFor([...coords, ...pinCoords]);
  const center: [number, number] = fit
    ? [(fit.sw[0] + fit.ne[0]) / 2, (fit.sw[1] + fit.ne[1]) / 2]
    : fence?.center
      ? [fence.center.lng, fence.center.lat]
      : [-1.9, 52.5];

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>On-site boundary</Text>
      <Text style={styles.sub}>
        {editable
          ? "Draw a custom zone, use a preset size, or clear to fall back to pin + 100 m."
          : hasPolygon
            ? "Guards inside this area count as on-site at check-in."
            : fence
              ? "No custom boundary — 100 m radius around the check-in pin is used."
              : "Location pin not set yet."}
      </Text>

      {loading ? (
        <View style={[styles.mapBox, { height: editable ? 280 : height }]}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : editable && pin ? (
        <GeofenceDrawEditor
          lat={pin.lat}
          lng={pin.lng}
          value={editPolygon}
          onChange={saveBoundary}
          height={280}
          disabled={saving}
        />
      ) : fence && (fence.center || coords.length > 0) ? (
        <View style={[styles.mapBox, { height }]}>
          <Mapbox.MapView style={StyleSheet.absoluteFill} styleURL={MAP_STYLE} scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false}>
            <Mapbox.Camera
              defaultSettings={{
                centerCoordinate: center,
                zoomLevel: fit ? 15 : 14,
              }}
            />
            <GeofenceLayers fences={fences} />
            {fence.center && (
              <Mapbox.MarkerView coordinate={[fence.center.lng, fence.center.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
                <View style={styles.mapPin} />
              </Mapbox.MarkerView>
            )}
          </Mapbox.MapView>
        </View>
      ) : editable && !pin ? (
        <View style={[styles.mapBox, { height: 120 }]}>
          <Text style={styles.muted}>Set a check-in location on this booking before drawing a boundary.</Text>
        </View>
      ) : null}

      {editable && isValidPolygon(editPolygon) && saving ? (
        <Text style={styles.saving}>Saving boundary…</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  title: { ...typography.titleCard, color: colors.text, marginBottom: 4 },
  sub: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm },
  mapBox: {
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  mapPin: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: "#fff",
  },
  muted: { ...typography.caption, color: colors.textMuted, textAlign: "center" },
  saving: { ...typography.caption, color: colors.accent, marginTop: spacing.sm },
});
