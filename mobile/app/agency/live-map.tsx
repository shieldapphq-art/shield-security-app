/**
 * Agency live operations map — every on-duty guard on one Mapbox map.
 *
 * Pin colours: red = active SOS, green = on site (checked in), orange = due
 * on site (shift window open but not checked in), blue = upcoming/confirmed,
 * grey = recently completed (shown for 1h after checkout, then dropped).
 * The bottom strip lists every pin so the map is never just anonymous dots —
 * tap a card to fly to that guard, tap a pin to jump to trail/SOS response.
 */

import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Mapbox, { MAP_STYLE, MAP_STYLE_SATELLITE, boundsFor, toCoord } from "../../lib/mapbox";
import { MapStyleToggle, type MapStyleChoice } from "../../components/maps/MapStyleToggle";
import { Buildings3D, MAP_3D_PITCH } from "../../components/maps/Buildings3D";
import { JobFilterSheet, NO_BOOKING, type MapJobOption } from "../../components/maps/JobFilterSheet";
import { GeofenceLayers, geofenceCoords } from "../../components/maps/GeofenceLayers";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { colors, typography, spacing, radius } from "../../theme";
import { useAgencyId } from "../../hooks/useAgencyId";
import {
  DEFAULT_GEOFENCE_RADIUS_M,
  fetchActiveSosAlerts,
  fetchBookingGeofences,
  fetchGpsSummaries,
  fetchLiveShifts,
  formatTime,
  isShiftLiveNow,
  type BookingGeofence,
  type LiveShift,
  type ShiftGpsSummary,
  type SosAlert,
} from "../../lib/agency";

const REFRESH_MS = 15000;
/** Completed shifts fall off the map this long after checkout. */
const COMPLETED_LINGER_MS = 60 * 60 * 1000;

type GuardPin = {
  shiftId: string;
  sosId: string | null;
  bookingId: string;
  guardName: string;
  eventName: string;
  siteLabel: string | null;
  lat: number;
  lng: number;
  lastSeen: string | null;
  kind: "sos" | "on_site" | "due" | "upcoming" | "done";
};

const PIN_META: Record<GuardPin["kind"], { color: string; label: string }> = {
  sos: { color: "#ef4444", label: "SOS" },
  on_site: { color: "#22c55e", label: "On site" },
  due: { color: "#f97316", label: "Due on site" },
  upcoming: { color: "#3b82f6", label: "Upcoming" },
  done: { color: "#9ca3af", label: "Completed" },
};

const KIND_ORDER: GuardPin["kind"][] = ["sos", "on_site", "due", "upcoming", "done"];

function pinKind(shift: LiveShift, sosShiftIds: Set<string>): GuardPin["kind"] {
  if (sosShiftIds.has(shift.id)) return "sos";
  if (shift.status === "checked_in") return "on_site";
  if (shift.status === "checked_out") return "done";
  if (isShiftLiveNow(shift.scheduled_start, shift.scheduled_end)) return "due";
  return "upcoming";
}

/** Coloured dot marker with a subtle halo; SOS pins get a bigger red halo. */
function PinDot({ color, sos }: { color: string; sos?: boolean }) {
  return (
    <View style={[pinStyles.halo, sos && pinStyles.haloSos, { backgroundColor: `${color}44` }]}>
      <View style={[pinStyles.dot, { backgroundColor: color }]} />
    </View>
  );
}

const pinStyles = StyleSheet.create({
  halo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  haloSos: { width: 40, height: 40, borderRadius: 20 },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#fff",
  },
});

export default function AgencyLiveMap() {
  const insets = useSafeAreaInsets();
  const { agencyId, ready } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [shifts, setShifts] = useState<LiveShift[]>([]);
  const [summaries, setSummaries] = useState<ShiftGpsSummary[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [geofences, setGeofences] = useState<BookingGeofence[]>([]);
  const [mapStyle, setMapStyle] = useState<MapStyleChoice>("dark");
  const [threeD, setThreeD] = useState(false);
  /** Booking ids to show. Empty = every job. */
  const [selectedJobs, setSelectedJobs] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const cameraRef = useRef<Mapbox.Camera | null>(null);

  const load = useCallback(async () => {
    if (!agencyId) return;
    const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
    const [live, gps, sos] = await Promise.all([
      fetchLiveShifts(agencyId),
      fetchGpsSummaries(agencyId, since),
      fetchActiveSosAlerts(agencyId),
    ]);
    setShifts(live);
    setSummaries(gps);
    setSosAlerts(sos);
    setLoading(false);
  }, [agencyId]);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const allPins = useMemo<GuardPin[]>(() => {
    const latestByShift = new Map(summaries.map((s) => [s.shiftId, s]));
    const sosByShift = new Map(
      sosAlerts.filter((a) => a.shift_id).map((a) => [a.shift_id as string, a.id]),
    );
    const sosShiftIds = new Set(sosByShift.keys());

    const out: GuardPin[] = [];
    for (const shift of shifts) {
      const gps = latestByShift.get(shift.id);
      if (!gps || gps.latestLat == null || gps.latestLng == null) continue;

      const kind = pinKind(shift, sosShiftIds);
      // Finished shifts linger for an hour so you can confirm the checkout,
      // then drop off — yesterday's pins are noise on a live ops map.
      if (kind === "done") {
        const endedAt = shift.actual_end ? new Date(shift.actual_end).getTime() : 0;
        if (Date.now() - endedAt > COMPLETED_LINGER_MS) continue;
      }

      out.push({
        shiftId: shift.id,
        sosId: sosByShift.get(shift.id) ?? null,
        bookingId: shift.booking_id ?? NO_BOOKING,
        guardName: shift.guardName ?? "Guard",
        eventName: shift.event_name ?? "Shift",
        siteLabel: shift.site_label,
        lat: gps.latestLat,
        lng: gps.latestLng,
        lastSeen: gps.lastRecordedAt,
        kind,
      });
    }
    out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    return out;
  }, [shifts, summaries, sosAlerts]);

  /** One entry per booking currently on the map, for the filter sheet. */
  const jobOptions = useMemo<MapJobOption[]>(() => {
    const byBooking = new Map<string, MapJobOption>();
    for (const pin of allPins) {
      const existing = byBooking.get(pin.bookingId);
      if (existing) {
        existing.total += 1;
        if (pin.kind === "on_site") existing.onSite += 1;
        if (pin.kind === "sos") existing.sos += 1;
      } else {
        byBooking.set(pin.bookingId, {
          id: pin.bookingId,
          name: pin.eventName,
          site: pin.siteLabel,
          total: 1,
          onSite: pin.kind === "on_site" ? 1 : 0,
          sos: pin.kind === "sos" ? 1 : 0,
        });
      }
    }
    // Jobs with an alert first, then busiest.
    return [...byBooking.values()].sort(
      (a, b) => b.sos - a.sos || b.onSite - a.onSite || b.total - a.total,
    );
  }, [allPins]);

  // Drop selections whose job has finished, otherwise the map would stay
  // empty with no obvious reason why.
  useEffect(() => {
    if (selectedJobs.length === 0) return;
    const live = new Set(jobOptions.map((j) => j.id));
    const kept = selectedJobs.filter((id) => live.has(id));
    if (kept.length !== selectedJobs.length) setSelectedJobs(kept);
  }, [jobOptions, selectedJobs]);

  const pins = useMemo(
    () =>
      selectedJobs.length === 0
        ? allPins
        : allPins.filter((p) => selectedJobs.includes(p.bookingId)),
    [allPins, selectedJobs],
  );

  // Site boundaries for the jobs on the map. Keyed on the booking ids rather
  // than the refresh tick — a geofence changes when somebody redraws it, not
  // every 15 seconds.
  const bookingKey = useMemo(
    () =>
      [...new Set(allPins.map((p) => p.bookingId))]
        .filter((id) => id !== NO_BOOKING)
        .sort()
        .join(","),
    [allPins],
  );

  useEffect(() => {
    if (!bookingKey) {
      setGeofences([]);
      return;
    }
    let cancelled = false;
    fetchBookingGeofences(bookingKey.split(",")).then((rows) => {
      if (!cancelled) setGeofences(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [bookingKey]);

  const visibleFences = useMemo(
    () =>
      selectedJobs.length === 0
        ? geofences
        : geofences.filter((f) => selectedJobs.includes(f.bookingId)),
    [geofences, selectedJobs],
  );

  // SOS alerts whose shift has no GPS pin still need to be visible. These are
  // never filtered out by job — hiding a panic alert behind a view setting is
  // not a trade-off worth making.
  const orphanSos = useMemo(
    () =>
      sosAlerts.filter(
        (a) => a.lat != null && a.lng != null && !allPins.some((p) => p.sosId === a.id),
      ),
    [sosAlerts, allPins],
  );

  const allCoords = useMemo(
    () => [
      ...pins.map((p) => ({ lat: p.lat, lng: p.lng })),
      ...orphanSos.map((a) => ({ lat: a.lat as number, lng: a.lng as number })),
      ...geofenceCoords(visibleFences),
    ],
    [pins, orphanSos, visibleFences],
  );

  const fitAll = useCallback(() => {
    const bounds = boundsFor(allCoords);
    if (!bounds) return;
    cameraRef.current?.fitBounds(bounds.ne, bounds.sw, [120, 60, 220, 60], 600);
  }, [allCoords]);

  const fittedOnce = useRef(false);
  useEffect(() => {
    if (fittedOnce.current || allCoords.length === 0) return;
    fittedOnce.current = true;
    // Give the map a beat to mount before the first fit.
    const t = setTimeout(fitAll, 350);
    return () => clearTimeout(t);
  }, [allCoords, fitAll]);

  // Refit when the job filter changes so the chosen crew fills the screen.
  // Deliberately keyed on the selection only — depending on fitAll directly
  // would re-centre every 15s refresh and fight whoever is panning the map.
  const fitAllRef = useRef(fitAll);
  useEffect(() => {
    fitAllRef.current = fitAll;
  }, [fitAll]);
  const filterTouched = useRef(false);
  useEffect(() => {
    if (!filterTouched.current) {
      filterTouched.current = true;
      return;
    }
    const t = setTimeout(() => fitAllRef.current(), 150);
    return () => clearTimeout(t);
  }, [selectedJobs]);

  const flyTo = useCallback((lat: number, lng: number) => {
    cameraRef.current?.setCamera({
      centerCoordinate: [lng, lat],
      zoomLevel: 15,
      animationDuration: 500,
    });
  }, []);

  const toggle3D = useCallback((next: boolean) => {
    setThreeD(next);
    cameraRef.current?.setCamera({
      pitch: next ? MAP_3D_PITCH : 0,
      animationDuration: 600,
    });
  }, []);

  const openPin = useCallback((pin: GuardPin) => {
    if (pin.kind === "sos" && pin.sosId) router.push(`/agency/sos/${pin.sosId}` as never);
    else router.push(`/agency/gps/${pin.shiftId}` as never);
  }, []);

  if (!ready || loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const first = allCoords[0];

  // Header summary, e.g. "1 on site · 2 upcoming"
  const counts = new Map<GuardPin["kind"], number>();
  for (const p of pins) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  const summary =
    KIND_ORDER.filter((k) => counts.has(k))
      .map((k) => `${counts.get(k)} ${PIN_META[k].label.toLowerCase()}`)
      .join(" · ") || "No guards reporting GPS";

  // The shaded areas need one line of explanation, since a dashed circle means
  // "nobody drew a boundary" rather than "this is the site".
  const drawnCount = visibleFences.filter((f) => f.ring).length;
  const fallbackCount = visibleFences.length - drawnCount;
  const geofenceLegend =
    drawnCount > 0 && fallbackCount > 0
      ? `Shaded = site boundary · dashed = ${DEFAULT_GEOFENCE_RADIUS_M}m check-in radius (none drawn)`
      : drawnCount > 0
        ? "Shaded area = on-site geofence"
        : fallbackCount > 0
          ? `Dashed circle = ${DEFAULT_GEOFENCE_RADIUS_M}m check-in radius — no boundary drawn`
          : null;

  const filtering = selectedJobs.length > 0;
  const filterLabel = !filtering
    ? "All jobs"
    : selectedJobs.length === 1
      ? (jobOptions.find((j) => j.id === selectedJobs[0])?.name ?? "1 job")
      : `${selectedJobs.length} jobs`;

  return (
    <View style={styles.container}>
      <Mapbox.MapView
        style={StyleSheet.absoluteFill}
        styleURL={mapStyle === "satellite" ? MAP_STYLE_SATELLITE : MAP_STYLE}
        scaleBarEnabled={false}
        compassEnabled={false}
        pitchEnabled={threeD}
        logoEnabled
        attributionPosition={{ bottom: 8, left: 8 }}
      >
        <Mapbox.Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: first ? toCoord(first) : [-1.5, 52.5],
            zoomLevel: first ? 12 : 5,
          }}
        />
        {threeD && <Buildings3D onSatellite={mapStyle === "satellite"} />}
        <GeofenceLayers fences={visibleFences} />
        {pins.map((pin) => (
          <Mapbox.MarkerView
            key={pin.shiftId}
            coordinate={[pin.lng, pin.lat]}
            anchor={{ x: 0.5, y: 0.5 }}
            allowOverlap
          >
            <TouchableOpacity onPress={() => openPin(pin)} activeOpacity={0.8}>
              <PinDot color={PIN_META[pin.kind].color} sos={pin.kind === "sos"} />
            </TouchableOpacity>
          </Mapbox.MarkerView>
        ))}
        {orphanSos.map((a) => (
          <Mapbox.MarkerView
            key={a.id}
            coordinate={[a.lng as number, a.lat as number]}
            anchor={{ x: 0.5, y: 0.5 }}
            allowOverlap
          >
            <TouchableOpacity
              onPress={() => router.push(`/agency/sos/${a.id}` as never)}
              activeOpacity={0.8}
            >
              <PinDot color={PIN_META.sos.color} sos />
            </TouchableOpacity>
          </Mapbox.MarkerView>
        ))}
      </Mapbox.MapView>

      {/* Overlay header */}
      <View style={[styles.topBar, { paddingTop: insets.top + spacing.xs }]}>
        <TouchableOpacity onPress={() => backOr(AGENCY_HOME)} style={styles.topBtn}>
          <Text style={styles.topBtnText}>← Back</Text>
        </TouchableOpacity>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.topTitle}>Live map</Text>
          <Text style={styles.topSummary}>{summary}</Text>
        </View>
        <TouchableOpacity onPress={fitAll} style={styles.topBtn}>
          <Text style={styles.topBtnText}>Fit all</Text>
        </TouchableOpacity>
      </View>

      {sosAlerts.length > 0 && (
        <TouchableOpacity
          style={[styles.sosBanner, { top: insets.top + 64 }]}
          onPress={() => router.push(`/agency/sos/${sosAlerts[0].id}` as never)}
        >
          <Text style={styles.sosBannerText}>
            🆘 {sosAlerts.length === 1 ? "1 active SOS alert" : `${sosAlerts.length} active SOS alerts`} — tap to
            respond
          </Text>
        </TouchableOpacity>
      )}

      <MapStyleToggle
        value={mapStyle}
        onChange={setMapStyle}
        threeD={threeD}
        onToggle3D={toggle3D}
        style={[
          styles.styleToggle,
          { top: insets.top + (sosAlerts.length > 0 ? 128 : 64) },
        ]}
      />

      {/* Guard cards — the "what am I looking at" strip */}
      <View style={[styles.bottomWrap, { paddingBottom: insets.bottom + spacing.sm }]}>
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterBtn, filtering && styles.filterBtnActive]}
            onPress={() => setFilterOpen(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Filter map by job"
          >
            <Text style={styles.filterIcon}>🎯</Text>
            <Text
              style={[styles.filterLabel, filtering && styles.filterLabelActive]}
              numberOfLines={1}
            >
              {filterLabel}
            </Text>
            <View style={styles.filterCount}>
              <Text style={styles.filterCountText}>{pins.length}</Text>
            </View>
            <Text style={styles.filterChevron}>▾</Text>
          </TouchableOpacity>

          {geofenceLegend && (
            <View style={styles.legend}>
              <Text style={styles.legendText} numberOfLines={2}>
                {geofenceLegend}
              </Text>
            </View>
          )}
        </View>

        {pins.length === 0 && orphanSos.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {filtering ? "No GPS for this job yet" : "No live GPS right now"}
            </Text>
            <Text style={styles.emptyText}>
              {filtering
                ? "Nobody on the selected job is reporting a position. Tap the job button to pick another or show all jobs."
                : "Guards appear here from 60 minutes before their shift starts until checkout. Completed shifts stay for an hour, then clear."}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: spacing.md, gap: spacing.sm }}
          >
            {orphanSos.map((a) => (
              <TouchableOpacity
                key={a.id}
                style={[styles.card, { borderColor: PIN_META.sos.color }]}
                onPress={() => flyTo(a.lat as number, a.lng as number)}
                onLongPress={() => router.push(`/agency/sos/${a.id}` as never)}
              >
                <View style={styles.cardHeader}>
                  <View style={[styles.dot, { backgroundColor: PIN_META.sos.color }]} />
                  <Text style={styles.cardName} numberOfLines={1}>
                    {a.guardName ?? "Guard"}
                  </Text>
                </View>
                <Text style={[styles.cardStatus, { color: PIN_META.sos.color }]}>Active SOS</Text>
                <TouchableOpacity onPress={() => router.push(`/agency/sos/${a.id}` as never)}>
                  <Text style={styles.cardLink}>Respond ›</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
            {pins.map((pin) => (
              <TouchableOpacity
                key={pin.shiftId}
                style={[styles.card, pin.kind === "sos" && { borderColor: PIN_META.sos.color }]}
                onPress={() => flyTo(pin.lat, pin.lng)}
              >
                <View style={styles.cardHeader}>
                  <View style={[styles.dot, { backgroundColor: PIN_META[pin.kind].color }]} />
                  <Text style={styles.cardName} numberOfLines={1}>
                    {pin.guardName}
                  </Text>
                </View>
                <Text style={[styles.cardStatus, { color: PIN_META[pin.kind].color }]}>
                  {PIN_META[pin.kind].label}
                  {pin.lastSeen ? ` · seen ${formatTime(pin.lastSeen)}` : ""}
                </Text>
                <Text style={styles.cardEvent} numberOfLines={1}>
                  {pin.eventName}
                </Text>
                <TouchableOpacity onPress={() => openPin(pin)}>
                  <Text style={styles.cardLink}>{pin.kind === "sos" ? "Respond ›" : "Track ›"}</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      <JobFilterSheet
        visible={filterOpen}
        jobs={jobOptions}
        selected={selectedJobs}
        onChange={setSelectedJobs}
        onClose={() => setFilterOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: "rgba(10, 14, 20, 0.85)",
  },
  topBtn: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  topBtnText: { ...typography.label, color: colors.accent },
  topTitle: { ...typography.titleCard, color: colors.text },
  topSummary: { ...typography.caption, color: colors.textMuted, marginTop: 1 },
  sosBanner: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    zIndex: 10,
    backgroundColor: "#7f1d1d",
    borderColor: "#ef4444",
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  sosBannerText: { ...typography.label, color: "#fecaca", textAlign: "center" },
  styleToggle: { position: "absolute", right: spacing.md, zIndex: 10 },
  bottomWrap: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingTop: spacing.sm,
  },
  filterRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: 260,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 9,
    borderRadius: radius.full,
    backgroundColor: "rgba(15, 20, 28, 0.95)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterBtnActive: { borderColor: colors.accent },
  filterIcon: { fontSize: 13 },
  filterLabel: { ...typography.caption, color: colors.text, fontWeight: "700", flexShrink: 1 },
  filterLabelActive: { color: colors.accent },
  filterCount: {
    minWidth: 20,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.full,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
  },
  filterCountText: { fontSize: 11, fontWeight: "800", color: colors.text },
  filterChevron: { fontSize: 11, color: colors.textMuted },
  legend: {
    flex: 1,
    marginLeft: spacing.sm,
    justifyContent: "center",
  },
  legendText: { fontSize: 10, lineHeight: 13, color: colors.textMuted },
  card: {
    width: 200,
    backgroundColor: "rgba(15, 20, 28, 0.95)",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 3,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  cardName: { ...typography.titleCard, color: colors.text, flex: 1 },
  cardStatus: { ...typography.caption, fontWeight: "700" },
  cardEvent: { ...typography.caption, color: colors.textMuted },
  cardLink: { ...typography.caption, color: colors.accent, marginTop: 4 },
  emptyCard: {
    marginHorizontal: spacing.md,
    backgroundColor: "rgba(15, 20, 28, 0.95)",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  emptyTitle: { ...typography.titleCard, color: colors.text, marginBottom: 4 },
  emptyText: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
});
