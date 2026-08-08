import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { AGENCY_TEAM, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import { fetchInvitations, formatDateTime, formatGBP, type AgencyInvitation } from "../../lib/agency";

export default function Invitations() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [invites, setInvites] = useState<AgencyInvitation[]>([]);

  const load = useCallback(async () => {
    if (!agencyId) return;
    try {
      setInvites(await tracked(fetchInvitations(agencyId)));
    } catch (err) {
      reportError("Agency invitations load failed", err);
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

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_TEAM)} style={styles.back}>
          <Text style={styles.link}>← Team</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Pending invitations</Text>
        <Text style={styles.subtitle}>Guards you&apos;ve invited who haven&apos;t responded yet.</Text>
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
          {invites.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No pending invitations</Text>
              <Text style={styles.emptyText}>Invite guards from the Team tab to grow your roster.</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={() => router.replace("/agency/find-staff")}>
                <Text style={styles.emptyBtnText}>Invite a guard</Text>
              </TouchableOpacity>
            </View>
          ) : (
            invites.map((i) => (
              <View key={i.id} style={styles.row}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{(i.guardName ?? "?").charAt(0).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{i.guardName ?? "Guard"}</Text>
                  <Text style={styles.meta}>
                    {i.role ?? "Security Guard"}
                    {i.hourly_rate ? ` · ${formatGBP(i.hourly_rate / 100)}/hr` : ""}
                  </Text>
                  <Text style={styles.time}>Sent {formatDateTime(i.created_at)}</Text>
                </View>
                <View style={styles.pending}>
                  <Text style={styles.pendingText}>Pending</Text>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 60 },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  subtitle: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, alignItems: "center" },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center", marginBottom: spacing.lg },
  emptyBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.md },
  emptyBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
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
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.warningSoft, alignItems: "center", justifyContent: "center" },
  avatarText: { ...typography.titleCard, color: colors.warning, fontWeight: "700" },
  name: { ...typography.titleCard, color: colors.text },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  time: { ...typography.captionMuted, color: colors.textMuted, marginTop: 2 },
  pending: { backgroundColor: colors.warningSoft, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  pendingText: { ...typography.captionMuted, color: colors.warning, fontWeight: "700" },
});
