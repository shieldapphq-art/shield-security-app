import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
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
  AgencyEmptyState,
  AgencyFilterPills,
  AgencyGroupLabel,
  AgencyPrimaryButton,
  AgencyScreenHeader,
  AgencySearchField,
  AgencySurface,
} from "../../components/agency/AgencyChrome";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  fetchAgencyBookings,
  formatDate,
  formatGBP,
  type AgencyBooking,
} from "../../lib/agency";
import {
  formatClockRange,
  groupBookings,
  staffingStatusMeta,
} from "../../lib/agency/bookingLabels";

const TAB_BAR_SPACE = AGENCY_TAB_BAR_SPACE;
type Filter = "all" | "active" | "awaiting" | "completed";

export default function AgencyBookings() {
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookings, setBookings] = useState<AgencyBooking[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!agencyId) return;
    try {
      setBookings(await tracked(fetchAgencyBookings(agencyId)));
    } catch (err) {
      reportError("Agency bookings load failed", err);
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

  const filtered = useMemo(() => {
    let rows = bookings;
    if (filter === "active") {
      rows = rows.filter((b) => ["pending", "confirmed", "in_progress"].includes(b.status));
    } else if (filter === "awaiting") {
      rows = rows.filter((b) => b.filledShifts === 0 && !["completed", "cancelled"].includes(b.status));
    } else if (filter === "completed") {
      rows = rows.filter((b) => ["completed", "cancelled"].includes(b.status));
    }
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (b) =>
          (b.event_name ?? "").toLowerCase().includes(q) ||
          (b.site_label ?? "").toLowerCase().includes(q),
      );
    }
    return rows;
  }, [bookings, filter, search]);

  const grouped = useMemo(() => groupBookings(filtered), [filtered]);

  const counts = useMemo(
    () => ({
      awaiting: bookings.filter((b) => b.filledShifts === 0 && !["completed", "cancelled"].includes(b.status)).length,
      active: bookings.filter((b) => ["pending", "confirmed", "in_progress"].includes(b.status)).length,
    }),
    [bookings],
  );

  const renderCard = (b: AgencyBooking) => {
    const staffing = staffingStatusMeta(b);
    const staffedPct = b.totalShifts > 0 ? Math.round((b.filledShifts / b.totalShifts) * 100) : 0;
    const timeRange = formatClockRange(b.start_time, b.end_time);

    return (
      <AgencySurface key={b.id} style={styles.card} onPress={() => router.push(`/agency/booking/${b.id}`)}>
        <View style={styles.cardTop}>
          <Text style={styles.cardName} numberOfLines={1}>
            {b.event_name ?? "Untitled booking"}
          </Text>
          <View style={[styles.statusBadge, { backgroundColor: staffing.bg }]}>
            <Text style={[styles.statusText, { color: staffing.color }]}>{staffing.label}</Text>
          </View>
        </View>
        <Text style={styles.cardMeta}>
          {formatDate(b.event_date)}
          {timeRange ? ` · ${timeRange}` : ""}
        </Text>
        {b.site_label ? (
          <Text style={styles.cardMeta} numberOfLines={1}>
            📍 {b.site_label}
          </Text>
        ) : null}
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${staffedPct}%` }]} />
        </View>
        <View style={styles.cardFooter}>
          <Text style={styles.cardStaffing}>
            {b.filledShifts}/{b.totalShifts} staffed
          </Text>
          <View style={styles.tags}>
            {b.source === "staffed" ? <Text style={styles.tagContract}>Venue contract</Text> : null}
            {b.self_managed ? (
              <Text style={styles.tagRoster}>Roster</Text>
            ) : (
              <Text style={styles.tagBoard}>Job board</Text>
            )}
            {b.estimated_total ? <Text style={styles.cardTotal}>{formatGBP(b.estimated_total)}</Text> : null}
          </View>
        </View>
      </AgencySurface>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <AgencyScreenHeader
          eyebrow="Work pipeline"
          title="Bookings"
          subtitle={`${bookings.length} total${counts.awaiting > 0 ? ` · ${counts.awaiting} awaiting staff` : ""}`}
          action={<AgencyPrimaryButton label="+ Post job" onPress={() => router.push("/agency/post-job")} compact />}
        />

        <AgencySearchField value={search} onChangeText={setSearch} placeholder="Search events or sites…" />

        <AgencyFilterPills
          value={filter}
          onChange={setFilter}
          options={[
            { key: "all", label: "All" },
            { key: "active", label: `Active (${counts.active})` },
            { key: "awaiting", label: `Awaiting (${counts.awaiting})` },
            { key: "completed", label: "Past" },
          ]}
        />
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
          {filtered.length === 0 ? (
            <AgencyEmptyState
              title="No bookings here"
              body="Post a job to the board or schedule shifts for your own roster."
              actionLabel="Post a job"
              onAction={() => router.push("/agency/post-job")}
            />
          ) : (
            grouped.map((section) => (
              <View key={section.key} style={{ marginBottom: spacing.lg }}>
                <AgencyGroupLabel label={section.label} />
                {section.items.map(renderCard)}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  toolbar: {
    zIndex: 10,
    backgroundColor: colors.backgroundAlt,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  card: { marginBottom: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  cardName: { ...typography.titleCard, color: colors.text, flex: 1 },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  statusText: { ...typography.captionMuted, fontWeight: "700" },
  cardMeta: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderMuted,
    marginTop: spacing.md,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: colors.accent, borderRadius: 2 },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
  },
  cardStaffing: { ...typography.label, color: colors.textSecondary },
  tags: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap", justifyContent: "flex-end" },
  tagContract: {
    ...typography.captionMuted,
    color: colors.warningLight,
    backgroundColor: colors.warningSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  tagRoster: {
    ...typography.captionMuted,
    color: colors.secondary,
    backgroundColor: colors.secondarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.full,
    overflow: "hidden",
  },
  tagBoard: {
    ...typography.captionMuted,
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.full,
    overflow: "hidden",
  },
  cardTotal: { ...typography.label, color: colors.text, fontWeight: "700" },
});
