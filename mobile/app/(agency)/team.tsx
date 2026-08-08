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
import { fetchRoster, fetchInvitations, formatGBP, type RosterGuard, type AgencyInvitation } from "../../lib/agency";

const TAB_BAR_SPACE = 120;

export default function AgencyTeam() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [roster, setRoster] = useState<RosterGuard[]>([]);
  const [invites, setInvites] = useState<AgencyInvitation[]>([]);

  const load = useCallback(async () => {
    if (!agencyId) return;
    try {
      const [staff, pending] = await tracked(
        Promise.all([fetchRoster(agencyId), fetchInvitations(agencyId)]),
      );
      setRoster(staff);
      setInvites(pending);
    } catch (err) {
      reportError("Agency team load failed", err);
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

  const available = roster.filter((g) => g.is_available).length;

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.lg, paddingHorizontal: spacing.lg }}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Team</Text>
            <Text style={styles.subtitle}>
              {roster.length} guard{roster.length !== 1 ? "s" : ""} · {available} available
            </Text>
          </View>
          <TouchableOpacity style={styles.inviteBtn} activeOpacity={0.85} onPress={() => router.push("/agency/find-staff")}>
            <Text style={styles.inviteBtnText}>+ Find staff</Text>
          </TouchableOpacity>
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
          <TouchableOpacity
            style={styles.invitesRow}
            activeOpacity={0.85}
            onPress={() => router.push("/agency/invitations")}
          >
            <Text style={styles.invitesIcon}>✉️</Text>
            <Text style={styles.invitesText}>Pending invitations</Text>
            <View style={styles.invitesCount}>
              <Text style={styles.invitesCountText}>{invites.length}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          {roster.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No guards yet</Text>
              <Text style={styles.emptyText}>Invite security professionals to build your roster.</Text>
              <TouchableOpacity style={styles.emptyBtn} activeOpacity={0.85} onPress={() => router.push("/agency/find-staff")}>
                <Text style={styles.emptyBtnText}>Find a guard</Text>
              </TouchableOpacity>
            </View>
          ) : (
            roster.map((g) => (
              <TouchableOpacity
                key={g.id}
                style={styles.guardRow}
                activeOpacity={0.8}
                onPress={() => router.push(`/agency/staff/${g.id}`)}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{g.display_name.charAt(0).toUpperCase()}</Text>
                  <View style={[styles.availDot, { backgroundColor: g.is_available ? colors.success : colors.textMuted }]} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.guardName} numberOfLines={1}>
                    {g.display_name}
                  </Text>
                  <Text style={styles.guardMeta} numberOfLines={1}>
                    {g.city ?? "—"}
                    {g.hourly_rate ? ` · ${formatGBP(g.hourly_rate)}/hr` : ""}
                  </Text>
                </View>
                {g.shield_score != null && (
                  <View style={styles.scorePill}>
                    <Text style={styles.scoreText}>{g.shield_score}</Text>
                  </View>
                )}
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  inviteBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.md },
  inviteBtnText: { ...typography.label, color: colors.textInverse, fontWeight: "700" },
  invitesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  invitesIcon: { fontSize: 20 },
  invitesText: { ...typography.titleCard, color: colors.text, flex: 1 },
  invitesCount: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  invitesCountText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  chevron: { ...typography.title, color: colors.textMuted },
  guardRow: {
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
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { ...typography.titleCard, color: colors.accent, fontWeight: "700" },
  availDot: { position: "absolute", bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.background },
  guardName: { ...typography.titleCard, color: colors.text },
  guardMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  scorePill: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full, backgroundColor: colors.surfaceElevated },
  scoreText: { ...typography.label, color: colors.accentLight, fontWeight: "700" },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, alignItems: "center" },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center", marginBottom: spacing.lg },
  emptyBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.md },
  emptyBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
});
