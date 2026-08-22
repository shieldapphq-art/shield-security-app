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
import { Avatar } from "../../components/ui/Avatar";
import {
  AGENCY_TAB_BAR_SPACE,
  AgencyEmptyState,
  AgencyFilterPills,
  AgencyPrimaryButton,
  AgencyScreenHeader,
  AgencySearchField,
  AgencySurface,
} from "../../components/agency/AgencyChrome";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import { fetchRoster, fetchInvitations, formatGBP, type RosterGuard, type AgencyInvitation } from "../../lib/agency";

const TAB_BAR_SPACE = AGENCY_TAB_BAR_SPACE;

export default function AgencyTeam() {
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [roster, setRoster] = useState<RosterGuard[]>([]);
  const [invites, setInvites] = useState<AgencyInvitation[]>([]);
  const [search, setSearch] = useState("");
  const [availFilter, setAvailFilter] = useState<"all" | "available">("all");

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

  const filteredRoster = useMemo(() => {
    const term = search.trim().toLowerCase();
    return roster.filter((g) => {
      if (availFilter === "available" && !g.is_available) return false;
      if (!term) return true;
      return (g.display_name ?? "").toLowerCase().includes(term) || (g.city ?? "").toLowerCase().includes(term);
    });
  }, [roster, search, availFilter]);

  return (
    <View style={styles.container}>
      <AgencyScreenHeader
        eyebrow="Roster"
        title="Team"
        subtitle={`${roster.length} guard${roster.length !== 1 ? "s" : ""} · ${available} available`}
        action={<AgencyPrimaryButton label="+ Find staff" onPress={() => router.push("/agency/find-staff")} compact />}
      />

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: TAB_BAR_SPACE }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <AgencySurface style={styles.invitesRow} onPress={() => router.push("/agency/invitations")}>
            <Text style={styles.invitesIcon}>✉️</Text>
            <Text style={styles.invitesText}>Pending invitations</Text>
            <View style={styles.invitesCount}>
              <Text style={styles.invitesCountText}>{invites.length}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </AgencySurface>

          <AgencySearchField value={search} onChangeText={setSearch} placeholder="Search by name or city…" inset={false} />

          <AgencyFilterPills
            value={availFilter}
            onChange={setAvailFilter}
            options={[
              { key: "all", label: "All" },
              { key: "available", label: `Available (${available})` },
            ]}
          />

          {roster.length === 0 ? (
            <AgencyEmptyState
              title="No guards yet"
              body="Invite security professionals to build your roster."
              actionLabel="Find a guard"
              onAction={() => router.push("/agency/find-staff")}
            />
          ) : filteredRoster.length === 0 ? (
            <AgencyEmptyState title="No matches" body="Try a different search or filter." />
          ) : (
            filteredRoster.map((g) => (
              <AgencySurface
                key={g.id}
                style={styles.guardRow}
                onPress={() => router.push(`/agency/staff/${g.id}`)}
              >
                <View>
                  <Avatar name={g.display_name} avatarUrl={g.avatar_url} size={44} />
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
              </AgencySurface>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  invitesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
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
    marginBottom: spacing.sm,
    padding: spacing.md,
  },
  availDot: { position: "absolute", bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.backgroundAlt },
  guardName: { ...typography.titleCard, color: colors.text },
  guardMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  scorePill: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full, backgroundColor: colors.surfaceElevated },
  scoreText: { ...typography.label, color: colors.accentLight, fontWeight: "700" },
});
