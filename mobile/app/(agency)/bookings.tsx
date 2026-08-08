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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  fetchAgencyBookings,
  bookingStatusMeta,
  formatDate,
  formatGBP,
  type AgencyBooking,
} from "../../lib/agency";

const TAB_BAR_SPACE = 120;
type Filter = "all" | "active" | "completed";

export default function AgencyBookings() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookings, setBookings] = useState<AgencyBooking[]>([]);
  const [filter, setFilter] = useState<Filter>("all");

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
    if (filter === "active") return bookings.filter((b) => ["pending", "confirmed", "in_progress"].includes(b.status));
    if (filter === "completed") return bookings.filter((b) => ["completed", "cancelled"].includes(b.status));
    return bookings;
  }, [bookings, filter]);

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.lg }}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Bookings</Text>
            <Text style={styles.subtitle}>{bookings.length} total</Text>
          </View>
          <TouchableOpacity style={styles.postBtn} activeOpacity={0.85} onPress={() => router.push("/agency/post-job")}>
            <Text style={styles.postBtnText}>+ Post job</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.filters}>
          {(["all", "active", "completed"] as Filter[]).map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.chip, filter === f && styles.chipActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                {f === "all" ? "All" : f === "active" ? "Active" : "Past"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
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
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No bookings here</Text>
              <Text style={styles.emptyText}>
                Post a job to the board or schedule shifts for your own roster.
              </Text>
              <TouchableOpacity style={styles.emptyBtn} activeOpacity={0.85} onPress={() => router.push("/agency/post-job")}>
                <Text style={styles.emptyBtnText}>Post a job</Text>
              </TouchableOpacity>
            </View>
          ) : (
            filtered.map((b) => {
              const meta = bookingStatusMeta(b.status);
              const staffed = b.totalShifts > 0 ? Math.round((b.filledShifts / b.totalShifts) * 100) : 0;
              return (
                <TouchableOpacity
                  key={b.id}
                  style={styles.card}
                  activeOpacity={0.85}
                  onPress={() => router.push(`/agency/booking/${b.id}`)}
                >
                  <View style={styles.cardTop}>
                    <Text style={styles.cardName} numberOfLines={1}>
                      {b.event_name ?? "Untitled booking"}
                    </Text>
                    <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                      <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                    </View>
                  </View>
                  <Text style={styles.cardMeta}>{formatDate(b.event_date)}</Text>
                  {b.site_label ? (
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      📍 {b.site_label}
                    </Text>
                  ) : null}
                  <View style={styles.cardFooter}>
                    <Text style={styles.cardStaffing}>
                      {b.filledShifts}/{b.totalShifts} filled · {staffed}%
                    </Text>
                    <View style={styles.tags}>
                      {b.self_managed ? (
                        <Text style={styles.tagRoster}>Roster</Text>
                      ) : (
                        <Text style={styles.tagBoard}>Job board</Text>
                      )}
                      {b.estimated_total ? <Text style={styles.cardTotal}>{formatGBP(b.estimated_total)}</Text> : null}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
  },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  postBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  postBtnText: { ...typography.label, color: colors.textInverse, fontWeight: "700" },
  filters: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accentSoft, borderColor: colors.borderActive },
  chipText: { ...typography.label, color: colors.textMuted },
  chipTextActive: { color: colors.accent },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  cardName: { ...typography.titleCard, color: colors.text, flex: 1 },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  statusText: { ...typography.captionMuted, fontWeight: "700" },
  cardMeta: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderMuted,
  },
  cardStaffing: { ...typography.label, color: colors.textSecondary },
  tags: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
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
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
    marginTop: spacing.xl,
  },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center", marginBottom: spacing.lg },
  emptyBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.md },
  emptyBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
});
