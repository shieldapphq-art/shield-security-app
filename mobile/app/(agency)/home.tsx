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
import { colors, typography, spacing, radius } from "../../theme";
import {
  AGENCY_TAB_BAR_SPACE,
  AgencyCountBadge,
  AgencyQuickAction,
  AgencyScreenHeader,
  AgencySectionTitle,
  AgencyStatTile,
  AgencySurface,
} from "../../components/agency/AgencyChrome";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  fetchLiveShifts,
  fetchAgencyBookings,
  fetchNotifications,
  fetchActiveSosAlerts,
  fetchCoverGaps,
  isShiftLiveNow,
  type LiveShift,
  type AgencyBooking,
  type SosAlert,
} from "../../lib/agency";

const TAB_BAR_SPACE = AGENCY_TAB_BAR_SPACE;

export default function AgencyHome() {
  const { agencyId, agencyName, userId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liveShifts, setLiveShifts] = useState<LiveShift[]>([]);
  const [bookings, setBookings] = useState<AgencyBooking[]>([]);
  const [unread, setUnread] = useState(0);
  const [sos, setSos] = useState<SosAlert[]>([]);
  const [unfilled, setUnfilled] = useState(0);

  const load = useCallback(async () => {
    if (!agencyId || !userId) return;
    try {
      const [live, books, notes, alerts, gaps] = await tracked(
        Promise.all([
          fetchLiveShifts(agencyId),
          fetchAgencyBookings(agencyId),
          fetchNotifications(userId, 40),
          fetchActiveSosAlerts(agencyId),
          fetchCoverGaps(agencyId),
        ]),
      );
      setLiveShifts(live);
      setBookings(books);
      setUnread(notes.filter((n) => !n.is_read).length);
      setSos(alerts);
      setUnfilled(gaps.length);
    } catch (err) {
      // Keep whatever loaded last on screen rather than blanking the dashboard
      // to zeros — an empty "0 on site" reads as "all quiet", which is the
      // worst possible lie to tell someone running an event.
      reportError("Agency dashboard load failed", err);
    } finally {
      setLoading(false);
    }
  }, [agencyId, userId]);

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

  const onSiteNow = liveShifts.filter((s) => s.status === "checked_in").length;
  const liveNow = liveShifts.filter((s) => isShiftLiveNow(s.scheduled_start, s.scheduled_end)).length;
  const openBookings = bookings.filter((b) => b.status === "confirmed" || b.status === "pending").length;

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
    >
      <AgencyScreenHeader
        eyebrow="Operations centre"
        title={agencyName ?? "Your agency"}
        subtitle="Live overview of shifts, cover, and alerts"
      />

      {sos.length > 0 && (
        <AgencySurface danger style={styles.sosBanner} onPress={() =>
            sos.length === 1
              ? router.push(`/agency/sos/${sos[0].id}` as never)
              : router.push("/(agency)/live")
          }>
          <View style={styles.sosRow}>
            <Text style={styles.sosIcon}>🆘</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.sosTitle}>
                {sos.length} active SOS alert{sos.length !== 1 ? "s" : ""}
              </Text>
              <Text style={styles.sosSub}>Tap to respond now</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>
        </AgencySurface>
      )}

      <View style={styles.statsRow}>
        <AgencyStatTile label="Live now" value={liveNow} tone="accent" />
        <AgencyStatTile label="On site" value={onSiteNow} />
      </View>
      <View style={styles.statsRow}>
        <AgencyStatTile label="Open jobs" value={openBookings} />
        <AgencyStatTile
          label="Unfilled"
          value={unfilled}
          tone={unfilled > 0 ? "warn" : "default"}
          onPress={() => router.push("/agency/cover" as never)}
        />
      </View>

      <AgencySectionTitle title="Quick actions" />
      <View style={styles.actionsGrid}>
        <AgencyQuickAction icon="🗺️" label="Live map" onPress={() => router.push("/agency/live-map" as never)} />
        <AgencyQuickAction icon="🗓️" label="Schedule" onPress={() => router.push("/agency/scheduler")} />
        <AgencyQuickAction icon="📢" label="Post job" onPress={() => router.push("/agency/post-job")} />
        <AgencyQuickAction icon="📋" label="Bookings" onPress={() => router.push("/(agency)/bookings")} />
        <AgencyQuickAction icon="👥" label="Team" onPress={() => router.push("/(agency)/team")} />
        <AgencyQuickAction icon="💬" label="Mission control" onPress={() => router.push("/agency/mission-control" as never)} />
      </View>

      <AgencySurface accent style={styles.inboxCard} onPress={() => router.push("/agency/attention")}>
        <View style={styles.inboxRow}>
          <Text style={styles.inboxIcon}>🔔</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.inboxTitle}>Attention inbox</Text>
            <Text style={styles.inboxSub}>
              {unread > 0 ? `${unread} unread notification${unread !== 1 ? "s" : ""}` : "You're all caught up"}
            </Text>
          </View>
          <AgencyCountBadge count={unread} />
        </View>
      </AgencySurface>

      <AgencySectionTitle
        title="Today's shifts"
        actionLabel="View live ›"
        onAction={() => router.push("/(agency)/live")}
      />
      {liveShifts.length === 0 ? (
        <AgencySurface style={styles.emptyCard}>
          <Text style={styles.emptyText}>No shifts scheduled in the next 24 hours.</Text>
        </AgencySurface>
      ) : (
        liveShifts.slice(0, 5).map((s) => (
          <AgencySurface
            key={s.id}
            style={styles.shiftRow}
            onPress={() => s.booking_id && router.push(`/agency/booking/${s.booking_id}`)}
          >
            <View style={styles.shiftInner}>
              <View style={[styles.dot, s.status === "checked_in" && styles.dotLive]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.shiftName} numberOfLines={1}>
                  {s.event_name ?? "Shift"}
                </Text>
                <Text style={styles.shiftMeta} numberOfLines={1}>
                  {s.guardName ?? "Unassigned"} · {s.role ?? "Guard"}
                </Text>
              </View>
              <Text style={styles.shiftStatus}>{s.status === "checked_in" ? "On site" : "Scheduled"}</Text>
            </View>
          </AgencySurface>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  centered: { flex: 1, backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
  sosBanner: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  sosRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sosIcon: { fontSize: 24 },
  sosTitle: { ...typography.titleCard, color: colors.errorLight },
  sosSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  chevron: { ...typography.title, color: colors.textMuted },
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: spacing.lg },
  inboxCard: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  inboxRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  inboxIcon: { fontSize: 22 },
  inboxTitle: { ...typography.titleCard, color: colors.text },
  inboxSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  emptyCard: { marginHorizontal: spacing.lg },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  shiftRow: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, padding: spacing.md },
  shiftInner: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.textMuted },
  dotLive: { backgroundColor: colors.success },
  shiftName: { ...typography.titleCard, color: colors.text },
  shiftMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  shiftStatus: { ...typography.caption, color: colors.textSecondary },
});
