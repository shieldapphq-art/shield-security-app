import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  fetchLiveShifts,
  fetchActiveSosAlerts,
  fetchCoverGaps,
  shiftStatusMeta,
  formatTime,
  isShiftLiveNow,
  type CoverGap,
  type LiveShift,
  type SosAlert,
} from "../../lib/agency";

const TAB_BAR_SPACE = 120;

export default function AgencyLive() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shifts, setShifts] = useState<LiveShift[]>([]);
  const [sos, setSos] = useState<SosAlert[]>([]);
  const [gaps, setGaps] = useState<CoverGap[]>([]);

  const load = useCallback(async () => {
    if (!agencyId) return;
    try {
      const [live, alerts, coverGaps] = await tracked(
        Promise.all([
          fetchLiveShifts(agencyId),
          fetchActiveSosAlerts(agencyId),
          fetchCoverGaps(agencyId),
        ]),
      );
      setShifts(live);
      setSos(alerts);
      setGaps(coverGaps);
    } catch (err) {
      // Hold the last known state: blanking live ops mid-event would read as
      // "no shifts running", which is never the right thing to show.
      reportError("Agency live ops load failed", err);
    } finally {
      setLoading(false);
    }
  }, [agencyId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const onSite = shifts.filter((s) => s.status === "checked_in");
  const upcoming = shifts.filter((s) => s.status !== "checked_in" && !isShiftLiveNow(s.scheduled_start, s.scheduled_end));
  const overdue = shifts.filter(
    (s) => s.status !== "checked_in" && isShiftLiveNow(s.scheduled_start, s.scheduled_end),
  );
  // A gap whose start time has passed is a site standing uncovered right now.
  const liveGaps = gaps.filter((g) => g.start != null && new Date(g.start).getTime() <= Date.now());

  return (
    <View style={styles.container}>
      <View style={[styles.headerRow, { paddingTop: insets.top + spacing.lg }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Live ops</Text>
          <Text style={styles.subtitle}>Who&apos;s on shift right now</Text>
        </View>
        <TouchableOpacity style={styles.mapBtn} onPress={() => router.push("/agency/live-map" as never)}>
          <Text style={styles.mapBtnText}>🗺️ Map</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: TAB_BAR_SPACE }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          {sos.length > 0 && (
            <View style={styles.sosSection}>
              <Text style={styles.sosHeading}>🆘 SOS alerts</Text>
              {sos.map((a) => (
                <TouchableOpacity
                  key={a.id}
                  style={styles.sosCard}
                  onPress={() => router.push(`/agency/sos/${a.id}` as never)}
                >
                  <Text style={styles.sosGuard}>{a.guardName ?? "Guard"}</Text>
                  <Text style={styles.sosMeta}>
                    {a.status ?? "active"} · {formatTime(a.created_at)} · tap to respond
                  </Text>
                  {a.lat != null && a.lng != null && (
                    <Text style={styles.sosCoords}>
                      {a.lat.toFixed(5)}, {a.lng.toFixed(5)}
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {gaps.length > 0 && (
            <TouchableOpacity
              style={[styles.coverCard, liveGaps.length > 0 && styles.coverCardUrgent]}
              activeOpacity={0.85}
              onPress={() => router.push("/agency/cover" as never)}
            >
              <Text style={styles.coverIcon}>⚡</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.coverTitle}>
                  {gaps.length} {gaps.length === 1 ? "shift needs" : "shifts need"} cover
                </Text>
                <Text style={styles.coverMeta}>
                  {liveGaps.length > 0
                    ? `${liveGaps.length} uncovered right now · tap to fill`
                    : "Tap to see who can work them"}
                </Text>
              </View>
              <Text style={styles.coverChevron}>›</Text>
            </TouchableOpacity>
          )}

          <Section title={`On site (${onSite.length})`}>
            {onSite.length === 0 ? (
              <Text style={styles.emptyText}>No guards checked in right now.</Text>
            ) : (
              onSite.map((s) => <LiveRow key={s.id} shift={s} />)
            )}
          </Section>

          {overdue.length > 0 && (
            <Section title={`Due on site (${overdue.length})`}>
              {overdue.map((s) => (
                <LiveRow key={s.id} shift={s} />
              ))}
            </Section>
          )}

          <Section title={`Upcoming (${upcoming.length})`}>
            {upcoming.length === 0 ? (
              <Text style={styles.emptyText}>Nothing scheduled in the next 24 hours.</Text>
            ) : (
              upcoming.map((s) => <LiveRow key={s.id} shift={s} />)
            )}
          </Section>
        </ScrollView>
      )}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: spacing.xl }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function LiveRow({ shift }: { shift: LiveShift }) {
  const meta = shiftStatusMeta(shift.status);
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.8}
      onPress={() => router.push(`/agency/gps/${shift.id}`)}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={1}>
          {shift.guardName ?? "Unassigned"}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {shift.event_name ?? "Shift"} · {shift.role ?? "Guard"}
        </Text>
        <Text style={styles.rowTime}>
          {formatTime(shift.scheduled_start)} – {formatTime(shift.scheduled_end)}
          {shift.site_label ? ` · ${shift.site_label}` : ""}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 6 }}>
        <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
          <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
        </View>
        <Text style={styles.trackLink}>Track ›</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  mapBtn: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  mapBtnText: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1, marginBottom: spacing.sm },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  coverCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.xl,
  },
  coverCardUrgent: { backgroundColor: colors.errorSoft, borderColor: colors.error },
  coverIcon: { fontSize: 22 },
  coverTitle: { ...typography.titleCard, color: colors.text },
  coverMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  coverChevron: { ...typography.title, color: colors.textMuted },

  sosSection: { marginBottom: spacing.xl },
  sosHeading: { ...typography.titleCard, color: colors.errorLight, marginBottom: spacing.sm },
  sosCard: {
    backgroundColor: colors.errorSoft,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  sosGuard: { ...typography.titleCard, color: colors.text },
  sosMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  sosCoords: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowName: { ...typography.titleCard, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  rowTime: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  statusText: { ...typography.captionMuted, fontWeight: "700" },
  trackLink: { ...typography.caption, color: colors.accent },
});
