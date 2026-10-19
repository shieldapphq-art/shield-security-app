import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import {
  VENUE_TAB_BAR_SPACE,
  VenueCountBadge,
  VenueQuickAction,
  VenueScreenHeader,
  VenueSectionTitle,
  VenueStatTile,
  VenueSurface,
} from "../../components/venue/VenueChrome";
import { useVenueId } from "../../hooks/useVenueId";
import { useUnreadNotifications } from "../../hooks/useUnreadNotifications";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import { isShiftLiveNow } from "../../lib/agency";
import {
  fetchVenueBookings,
  fetchVenueLiveShifts,
  type VenueBooking,
  type VenueLiveShift,
} from "../../lib/venue/queries";

const TAB_BAR_SPACE = VENUE_TAB_BAR_SPACE;

export default function VenueHome() {
  const { venueId, venueName, userId } = useVenueId();
  const { unread } = useUnreadNotifications(userId);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liveShifts, setLiveShifts] = useState<VenueLiveShift[]>([]);
  const [bookings, setBookings] = useState<VenueBooking[]>([]);

  const load = useCallback(async () => {
    if (!venueId) return;
    try {
      const [live, books] = await tracked(
        Promise.all([fetchVenueLiveShifts(venueId), fetchVenueBookings(venueId)]),
      );
      setLiveShifts(live);
      setBookings(books);
    } catch (err) {
      // Hold the last known picture rather than blanking to zeros — an empty
      // "0 on site" reads as "all quiet", the worst lie to tell a venue mid-event.
      reportError("Venue dashboard load failed", err);
    } finally {
      setLoading(false);
    }
  }, [venueId]);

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
  const liveNow = liveShifts.filter((s) =>
    isShiftLiveNow(s.scheduled_start, s.scheduled_end),
  ).length;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const openBookings = bookings.filter((b) => {
    if (!["confirmed", "pending"].includes(b.status)) return false;
    // Only count bookings that still matter from today forward.
    if (!b.event_date) return true;
    return new Date(`${b.event_date}T00:00:00`) >= today;
  }).length;
  // Match Live: unfilled slots in tonight’s ±24h window, not all-time backlog.
  const DONE = new Set(["completed", "cancelled", "no_show", "checked_out"]);
  const awaitingStaff = liveShifts.filter(
    (s) => !s.personnel_id && !DONE.has((s.status || "").toLowerCase()),
  ).length;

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
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
      }
    >
      <VenueScreenHeader
        eyebrow="Tonight"
        title={venueName ?? "Your venue"}
        subtitle="Cover, check-ins, and bookings"
      />

      <View style={styles.statsRow}>
        <VenueStatTile label="Live now" value={liveNow} tone="accent" />
        <VenueStatTile label="On site" value={onSiteNow} />
      </View>
      <View style={styles.statsRow}>
        <VenueStatTile label="Open bookings" value={openBookings} />
        <VenueStatTile
          label="Unfilled tonight"
          value={awaitingStaff}
          tone={awaitingStaff > 0 ? "warn" : "default"}
          onPress={() => router.push("/(venue)/bookings")}
        />
      </View>

      <VenueSectionTitle title="Quick actions" />
      <View style={styles.actionsGrid}>
        <VenueQuickAction icon="🛡️" label="Book security" onPress={() => router.push("/booking/new")} />
        <VenueQuickAction icon="📡" label="Live tonight" onPress={() => router.push("/(venue)/live")} />
        <VenueQuickAction icon="🔎" label="Find staff" onPress={() => router.push("/venue/find-staff")} />
        <VenueQuickAction icon="💬" label="Mission control" onPress={() => router.push("/(venue)/mission-control")} />
      </View>

      <VenueSurface accent style={styles.inboxCard} onPress={() => router.push("/venue/attention")}>
        <View style={styles.inboxRow}>
          <Text style={styles.inboxIcon}>🔔</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.inboxTitle}>Needs attention</Text>
            <Text style={styles.inboxSub}>
              {unread > 0
                ? `${unread} unread notification${unread !== 1 ? "s" : ""}`
                : "You're all caught up"}
            </Text>
          </View>
          <VenueCountBadge count={unread} />
        </View>
      </VenueSurface>

      <VenueSectionTitle
        title="Tonight's cover"
        actionLabel="View live ›"
        onAction={() => router.push("/(venue)/live")}
      />
      {liveShifts.length === 0 ? (
        <VenueSurface style={styles.emptyCard}>
          <Text style={styles.emptyText}>No shifts scheduled in the next 24 hours.</Text>
        </VenueSurface>
      ) : (
        liveShifts.slice(0, 5).map((s) => (
          <VenueSurface
            key={s.id}
            style={styles.shiftRow}
            onPress={() => s.booking_id && router.push(`/booking-manage?id=${s.booking_id}`)}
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
              <Text style={styles.shiftStatus}>
                {s.status === "checked_in" ? "On site" : "Scheduled"}
              </Text>
            </View>
          </VenueSurface>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  centered: { flex: 1, backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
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
