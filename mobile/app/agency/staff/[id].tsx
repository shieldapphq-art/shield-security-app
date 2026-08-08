import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../../theme";
import { AGENCY_TEAM, backOr } from "../../../lib/navigation";
import { useAgencyId } from "../../../hooks/useAgencyId";
import { fetchStaffMember, shiftStatusMeta, formatGBP, formatDateTime, type StaffDetail } from "../../../lib/agency";

export default function StaffDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<StaffDetail | null>(null);

  const load = useCallback(async () => {
    if (!agencyId || !id) return;
    setDetail(await fetchStaffMember(agencyId, id));
    setLoading(false);
  }, [agencyId, id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const guard = detail?.guard;
  if (!guard) {
    return (
      <View style={[styles.centered, { paddingHorizontal: spacing.xl }]}>
        <Text style={styles.errText}>Guard not found.</Text>
        <TouchableOpacity onPress={() => backOr(AGENCY_TEAM)} style={{ marginTop: spacing.lg }}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const completed = detail!.recentShifts.filter((s) => s.status === "checked_out").length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: 48 }}>
      <TouchableOpacity onPress={() => backOr(AGENCY_TEAM)} style={styles.back}>
        <Text style={styles.link}>← Team</Text>
      </TouchableOpacity>

      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{guard.display_name.charAt(0).toUpperCase()}</Text>
        </View>
        <Text style={styles.name}>{guard.display_name}</Text>
        <Text style={styles.sub}>{guard.city ?? "—"}</Text>
        <View style={styles.headerTags}>
          <View style={[styles.pill, { backgroundColor: guard.is_available ? colors.successSoft : colors.surface }]}>
            <Text style={[styles.pillText, { color: guard.is_available ? colors.success : colors.textMuted }]}>
              {guard.is_available ? "Available" : "Unavailable"}
            </Text>
          </View>
          {detail!.role ? (
            <View style={[styles.pill, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.pillText, { color: colors.accent }]}>{detail!.role}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.statsRow}>
        <Stat label="Shield score" value={guard.shield_score != null ? String(guard.shield_score) : "—"} />
        <Stat label="Rate" value={guard.hourly_rate ? `${formatGBP(guard.hourly_rate)}/hr` : "—"} />
        <Stat label="Shifts done" value={String(completed)} />
      </View>

      <Text style={styles.sectionTitle}>Recent shifts</Text>
      {detail!.recentShifts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No shifts with your agency yet.</Text>
        </View>
      ) : (
        detail!.recentShifts.map((s) => {
          const m = shiftStatusMeta(s.status);
          return (
            <View key={s.id} style={styles.shiftRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.shiftName} numberOfLines={1}>
                  {s.event_name ?? "Shift"}
                </Text>
                <Text style={styles.shiftMeta}>{formatDateTime(s.scheduled_start)}</Text>
              </View>
              <View style={[styles.badge, { backgroundColor: m.bg }]}>
                <Text style={[styles.badgeText, { color: m.color }]}>{m.label}</Text>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  errText: { ...typography.body, color: colors.text },
  back: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  link: { ...typography.label, color: colors.accent },
  header: { alignItems: "center", paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  avatarText: { ...typography.display, color: colors.accent, fontWeight: "700" },
  name: { ...typography.title, color: colors.text },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 2 },
  headerTags: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  pill: { paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.full },
  pillText: { ...typography.captionMuted, fontWeight: "700" },
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, alignItems: "center" },
  statValue: { ...typography.title, color: colors.text },
  statLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1, paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  emptyCard: { marginHorizontal: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  shiftRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  shiftName: { ...typography.titleCard, color: colors.text },
  shiftMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  badgeText: { ...typography.captionMuted, fontWeight: "700" },
});
