import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { useVenueId } from "../../hooks/useVenueId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  acknowledgeIncident,
  formatDate,
  requestIncidentReportForShift,
  type AgencyIncident,
  type AgencyPostShiftSummary,
  type PendingIncidentReport,
} from "../../lib/agency";
import {
  fetchVenueIncidents,
  fetchVenuePostShiftSummaries,
  fetchVenuePendingIncidentReports,
} from "../../lib/venue/queries";

type Tab = "summaries" | "incidents" | "requests";

const SEVERITY_COLOR: Record<string, string> = {
  low: colors.accent,
  medium: colors.warning,
  high: "#f97316",
  critical: colors.error,
};

export default function VenueIncidentsScreen() {
  const insets = useSafeAreaInsets();
  const { venueId } = useVenueId();
  const [tab, setTab] = useState<Tab>("summaries");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summaries, setSummaries] = useState<AgencyPostShiftSummary[]>([]);
  const [incidents, setIncidents] = useState<AgencyIncident[]>([]);
  const [pending, setPending] = useState<PendingIncidentReport[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!venueId) return;
    try {
      const [s, i, p] = await tracked(
        Promise.all([
          fetchVenuePostShiftSummaries(venueId),
          fetchVenueIncidents(venueId),
          fetchVenuePendingIncidentReports(venueId),
        ]),
      );
      setSummaries(s);
      setIncidents(i);
      setPending(p);
    } catch (err) {
      reportError("Venue incidents load failed", err);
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

  const onAcknowledge = async (inc: AgencyIncident) => {
    setBusyId(inc.id);
    try {
      await acknowledgeIncident(inc.id);
      await load();
    } catch (e) {
      Alert.alert("Couldn't acknowledge", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const onRequestReport = async (row: PendingIncidentReport) => {
    setBusyId(row.id);
    try {
      await requestIncidentReportForShift({
        shiftId: row.id,
        bookingId: row.bookingId,
        venueId,
      });
      await load();
      Alert.alert("Requested", "The guard will see this in Mission Control.");
    } catch (e) {
      Alert.alert("Couldn't request", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg }}>
        <TouchableOpacity onPress={() => router.back()} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Incidents & reports</Text>
        <Text style={styles.sub}>
          Post-shift summaries, individual incidents, and outstanding report requests from your sites.
        </Text>
      </View>

      <View style={styles.tabs}>
        {(
          [
            ["summaries", "Summaries"],
            ["incidents", "Incidents"],
            ["requests", `Pending (${pending.length})`],
          ] as const
        ).map(([id, label]) => (
          <TouchableOpacity key={id} style={[styles.tab, tab === id && styles.tabActive]} onPress={() => setTab(id)}>
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          {tab === "summaries" &&
            (summaries.length === 0 ? (
              <Empty text="No post-shift summaries yet." />
            ) : (
              summaries.map((s) => (
                <View key={s.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{s.event_name}</Text>
                  <Text style={styles.cardMeta}>
                    {s.personnel_name} · {formatDate(s.event_date)}
                  </Text>
                  {s.total_incidents > 0 ? (
                    <Text style={styles.cardHighlight}>{s.total_incidents} incident(s) logged</Text>
                  ) : null}
                  <Text style={styles.cardBody} numberOfLines={4}>
                    {s.summary_text || s.shift_notes || "No notes provided."}
                  </Text>
                </View>
              ))
            ))}

          {tab === "incidents" &&
            (incidents.length === 0 ? (
              <Empty text="No individual incident reports yet." />
            ) : (
              incidents.map((inc) => (
                <View key={inc.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>{inc.eventName}</Text>
                    <View style={[styles.severity, { backgroundColor: `${SEVERITY_COLOR[inc.severity] ?? colors.warning}22` }]}>
                      <Text style={[styles.severityText, { color: SEVERITY_COLOR[inc.severity] ?? colors.warning }]}>
                        {inc.severity}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.cardMeta}>
                    {inc.reference} · {inc.reportedBy} · {inc.occurredAt}
                  </Text>
                  <Text style={styles.cardBody}>{inc.description}</Text>
                  {inc.policeInvolved ? <Text style={styles.cardHighlight}>Police involved</Text> : null}
                  {!inc.acknowledged ? (
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() => onAcknowledge(inc)}
                      disabled={busyId === inc.id}
                    >
                      <Text style={styles.actionText}>{busyId === inc.id ? "…" : "Acknowledge"}</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={styles.ackText}>✓ Acknowledged</Text>
                  )}
                </View>
              ))
            ))}

          {tab === "requests" &&
            (pending.length === 0 ? (
              <Empty text="No outstanding report requests." />
            ) : (
              pending.map((row) => (
                <View key={row.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{row.eventName}</Text>
                  <Text style={styles.cardMeta}>
                    {row.staffName} · {formatDate(row.date)}
                  </Text>
                  <Text style={styles.cardBody}>
                    {row.requested ? "Report already requested — waiting on guard." : "Shift completed with no report submitted."}
                  </Text>
                  <View style={styles.rowActions}>
                    {!row.requested ? (
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => onRequestReport(row)}
                        disabled={busyId === row.id}
                      >
                        <Text style={styles.actionText}>{busyId === row.id ? "…" : "Request report"}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {row.bookingId ? (
                      <TouchableOpacity onPress={() => router.push(`/booking-manage?id=${row.bookingId}`)}>
                        <Text style={styles.link}>View booking</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              ))
            ))}
        </ScrollView>
      )}
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm },
  tab: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  tabActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { ...typography.caption, color: colors.textMuted, fontWeight: "600" },
  tabTextActive: { color: colors.textInverse },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xl },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  cardTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.sm },
  cardTitle: { ...typography.titleCard, color: colors.text, flex: 1 },
  cardMeta: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  cardHighlight: { ...typography.caption, color: colors.warning, marginTop: spacing.xs, fontWeight: "600" },
  cardBody: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.sm, lineHeight: 20 },
  severity: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full },
  severityText: { ...typography.captionMuted, fontWeight: "700", textTransform: "capitalize" },
  actionBtn: { marginTop: spacing.sm, alignSelf: "flex-start", backgroundColor: colors.accent, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.sm },
  actionText: { ...typography.caption, color: colors.textInverse, fontWeight: "700" },
  ackText: { ...typography.caption, color: colors.success, marginTop: spacing.sm, fontWeight: "600" },
  rowActions: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm },
});
