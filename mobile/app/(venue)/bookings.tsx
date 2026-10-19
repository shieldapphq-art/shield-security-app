import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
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
  VenueEmptyState,
  VenueFilterPills,
  VenuePrimaryButton,
  VenueScreenHeader,
  VenueSearchField,
  VenueSurface,
} from "../../components/venue/VenueChrome";
import { useVenueId } from "../../hooks/useVenueId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import { formatDate, formatGBP } from "../../lib/agency";
import { fetchVenueBookings, type VenueBooking } from "../../lib/venue/queries";

const TAB_BAR_SPACE = VENUE_TAB_BAR_SPACE;
type Filter = "all" | "upcoming" | "live" | "past";

function fmtTime(t: string | null) {
  if (!t) return "";
  return t.slice(0, 5);
}

function statusMeta(status: string): { label: string; color: string; bg: string } {
  const s = (status || "pending").toLowerCase();
  if (["pending", "confirmed"].includes(s))
    return { label: "Awaiting guards", color: colors.warningLight, bg: colors.warningSoft };
  if (s === "in_progress" || s === "active")
    return { label: "Live", color: colors.success, bg: colors.successSoft };
  if (s === "completed")
    return { label: "Completed", color: colors.info, bg: colors.infoSoft };
  if (s === "cancelled")
    return { label: "Cancelled", color: colors.errorLight, bg: colors.errorSoft };
  return { label: status, color: colors.textMuted, bg: colors.surface };
}

export default function VenueBookings() {
  const { venueId } = useVenueId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookings, setBookings] = useState<VenueBooking[]>([]);
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!venueId) return;
    try {
      setBookings(await tracked(fetchVenueBookings(venueId)));
    } catch (err) {
      reportError("Venue bookings load failed", err);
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

  const filtered = useMemo(() => {
    const todayStart = new Date(new Date().toDateString());
    let rows = bookings;
    if (filter === "upcoming") {
      rows = rows.filter((b) => {
        const s = (b.status || "").toLowerCase();
        const d = b.event_date ? new Date(`${b.event_date}T00:00:00`) : null;
        return (d ? d >= todayStart : false) && ["pending", "confirmed"].includes(s);
      });
    } else if (filter === "live") {
      rows = rows.filter((b) => ["in_progress", "active"].includes((b.status || "").toLowerCase()));
    } else if (filter === "past") {
      rows = rows.filter((b) => ["completed", "cancelled"].includes((b.status || "").toLowerCase()));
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

  const counts = useMemo(() => {
    const todayStart = new Date(new Date().toDateString());
    return {
      upcoming: bookings.filter((b) => {
        const s = (b.status || "").toLowerCase();
        const d = b.event_date ? new Date(`${b.event_date}T00:00:00`) : null;
        return (d ? d >= todayStart : false) && ["pending", "confirmed"].includes(s);
      }).length,
      live: bookings.filter((b) => ["in_progress", "active"].includes((b.status || "").toLowerCase()))
        .length,
    };
  }, [bookings]);

  const renderCard = (b: VenueBooking) => {
    const meta = statusMeta(b.status);
    const staffedPct = b.totalShifts > 0 ? Math.round((b.filledShifts / b.totalShifts) * 100) : 0;
    const timeRange =
      b.start_time && b.end_time ? `${fmtTime(b.start_time)} – ${fmtTime(b.end_time)}` : "";
    const total = b.final_total ?? b.estimated_total;

    return (
      <VenueSurface key={b.id} style={styles.card} onPress={() => router.push(`/booking-manage?id=${b.id}`)}>
        <View style={styles.cardTop}>
          <Text style={styles.cardName} numberOfLines={1}>
            {b.event_name ?? "Security booking"}
          </Text>
          <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
            <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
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
        {b.totalShifts > 0 ? (
          <>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${staffedPct}%` }]} />
            </View>
            <View style={styles.cardFooter}>
              <Text style={styles.cardStaffing}>
                {b.filledShifts}/{b.totalShifts} staffed
              </Text>
              {total != null ? <Text style={styles.cardTotal}>{formatGBP(total)}</Text> : null}
            </View>
          </>
        ) : (
          total != null && (
            <View style={styles.cardFooter}>
              <Text style={styles.cardStaffing}>Not yet staffed</Text>
              <Text style={styles.cardTotal}>{formatGBP(total)}</Text>
            </View>
          )
        )}
      </VenueSurface>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <VenueScreenHeader
          eyebrow="Your bookings"
          title="Bookings"
          subtitle={`${bookings.length} total${counts.upcoming > 0 ? ` · ${counts.upcoming} upcoming` : ""}`}
          action={<VenuePrimaryButton label="+ New" onPress={() => router.push("/booking/new")} compact />}
        />

        <VenueSearchField value={search} onChangeText={setSearch} placeholder="Search events or sites…" />

        <VenueFilterPills
          value={filter}
          onChange={setFilter}
          options={[
            { key: "upcoming", label: `Upcoming (${counts.upcoming})` },
            { key: "live", label: `Live (${counts.live})` },
            { key: "all", label: "All" },
            { key: "past", label: "Past" },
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
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
          }
        >
          {filtered.length === 0 ? (
            <VenueEmptyState
              title="No bookings here"
              body="Book security for your next event and it'll show up here."
              actionLabel="Book security"
              onAction={() => router.push("/booking/new")}
            />
          ) : (
            filtered.map(renderCard)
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
  cardTotal: { ...typography.label, color: colors.text, fontWeight: "700" },
});
