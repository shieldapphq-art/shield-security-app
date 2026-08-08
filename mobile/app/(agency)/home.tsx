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
  fetchAgencyBookings,
  fetchNotifications,
  fetchActiveSosAlerts,
  fetchCoverGaps,
  isShiftLiveNow,
  type LiveShift,
  type AgencyBooking,
  type SosAlert,
} from "../../lib/agency";

const TAB_BAR_SPACE = 120;

export default function AgencyHome() {
  const insets = useSafeAreaInsets();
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
      contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: TAB_BAR_SPACE }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
    >
      <View style={styles.header}>
        <Text style={styles.greeting}>Operations</Text>
        <Text style={styles.agencyName}>{agencyName ?? "Your agency"}</Text>
      </View>

      {sos.length > 0 && (
        <TouchableOpacity
          style={styles.sosBanner}
          activeOpacity={0.85}
          onPress={() =>
            sos.length === 1
              ? router.push(`/agency/sos/${sos[0].id}` as never)
              : router.push("/(agency)/live")
          }
        >
          <Text style={styles.sosIcon}>🆘</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.sosTitle}>
              {sos.length} active SOS alert{sos.length !== 1 ? "s" : ""}
            </Text>
            <Text style={styles.sosSub}>Tap to respond now</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      )}

      {/* Stat tiles */}
      <View style={styles.statsRow}>
        <StatTile label="Live now" value={liveNow} accent />
        <StatTile label="On site" value={onSiteNow} />
      </View>
      <View style={styles.statsRow}>
        <StatTile label="Open jobs" value={openBookings} />
        <StatTile
          label="Unfilled"
          value={unfilled}
          warn={unfilled > 0}
          onPress={() => router.push("/agency/cover" as never)}
        />
      </View>

      {/* Quick actions */}
      <Text style={styles.sectionTitle}>Quick actions</Text>
      <View style={styles.actionsGrid}>
        <QuickAction icon="🗺️" label="Live map" onPress={() => router.push("/agency/live-map" as never)} />
        <QuickAction icon="🗓️" label="Schedule shifts" onPress={() => router.push("/agency/scheduler")} />
        <QuickAction icon="📢" label="Post job" onPress={() => router.push("/agency/post-job")} />
        <QuickAction icon="📋" label="Bookings" onPress={() => router.push("/(agency)/bookings")} />
        <QuickAction icon="👥" label="Team" onPress={() => router.push("/(agency)/team")} />
        <QuickAction icon="💬" label="Mission control" onPress={() => router.push("/agency/mission-control" as never)} />
      </View>

      {/* Attention inbox */}
      <TouchableOpacity style={styles.inboxCard} activeOpacity={0.85} onPress={() => router.push("/(agency)/more")}>
        <Text style={styles.inboxIcon}>🔔</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.inboxTitle}>Attention inbox</Text>
          <Text style={styles.inboxSub}>
            {unread > 0 ? `${unread} unread notification${unread !== 1 ? "s" : ""}` : "You're all caught up"}
          </Text>
        </View>
        {unread > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Today's shifts */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Today&apos;s shifts</Text>
        <TouchableOpacity onPress={() => router.push("/(agency)/live")}>
          <Text style={styles.link}>View live ›</Text>
        </TouchableOpacity>
      </View>
      {liveShifts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No shifts scheduled in the next 24 hours.</Text>
        </View>
      ) : (
        liveShifts.slice(0, 5).map((s) => (
          <TouchableOpacity
            key={s.id}
            style={styles.shiftRow}
            activeOpacity={0.8}
            onPress={() => s.booking_id && router.push(`/agency/booking/${s.booking_id}`)}
          >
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
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

function StatTile({
  label,
  value,
  accent,
  warn,
  onPress,
}: {
  label: string;
  value: number;
  accent?: boolean;
  warn?: boolean;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={[styles.statValue, accent && { color: colors.accent }, warn && { color: colors.warning }]}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </>
  );

  if (!onPress) return <View style={styles.statTile}>{body}</View>;

  return (
    <TouchableOpacity style={styles.statTile} activeOpacity={0.8} onPress={onPress}>
      {body}
    </TouchableOpacity>
  );
}

function QuickAction({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.action} activeOpacity={0.8} onPress={onPress}>
      <Text style={styles.actionIcon}>{icon}</Text>
      <Text style={styles.actionLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  header: { paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  greeting: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1 },
  agencyName: { ...typography.display, color: colors.text, marginTop: 2 },
  sosBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.errorSoft,
    borderWidth: 1,
    borderColor: colors.error,
  },
  sosIcon: { fontSize: 24 },
  sosTitle: { ...typography.titleCard, color: colors.errorLight },
  sosSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  chevron: { ...typography.title, color: colors.textMuted },
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  statTile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  statValue: { ...typography.display, fontSize: 28, color: colors.text },
  statLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { ...typography.title, color: colors.text, paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.md },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingRight: spacing.lg,
  },
  link: { ...typography.label, color: colors.accent, marginTop: spacing.xl, marginBottom: spacing.md },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: spacing.lg },
  action: {
    width: "47.5%",
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    alignItems: "center",
  },
  actionIcon: { fontSize: 26, marginBottom: spacing.xs },
  actionLabel: { ...typography.label, color: colors.text },
  inboxCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inboxIcon: { fontSize: 22 },
  inboxTitle: { ...typography.titleCard, color: colors.text },
  inboxSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  badgeText: { ...typography.caption, color: colors.textInverse, fontWeight: "700" },
  emptyCard: {
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  shiftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.textMuted },
  dotLive: { backgroundColor: colors.success },
  shiftName: { ...typography.titleCard, color: colors.text },
  shiftMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  shiftStatus: { ...typography.caption, color: colors.textSecondary },
});
