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
import { AGENCY_TEAM, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  cancelInvitation,
  fetchInvitations,
  formatDateTime,
  formatGBP,
  type AgencyInvitation,
} from "../../lib/agency";
import { resendInvitation } from "../../lib/agency/api";

function expiresLabel(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "Expired";
  const h = Math.ceil(ms / 3600000);
  if (h < 24) return `Expires in ${h}h`;
  return `Expires in ${Math.ceil(h / 24)}d`;
}

export default function Invitations() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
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

  const onResend = (invite: AgencyInvitation) => {
    Alert.alert("Resend invitation?", `Send another invite to ${invite.guardName ?? "this guard"}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Resend",
        onPress: async () => {
          setBusyId(invite.id);
          try {
            await resendInvitation(invite);
            await load();
            Alert.alert("Sent", "A fresh invitation was sent.");
          } catch (e) {
            Alert.alert("Couldn't resend", e instanceof Error ? e.message : "Please try again.");
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  const onCancel = (invite: AgencyInvitation) => {
    Alert.alert("Cancel invitation?", `Withdraw the invite to ${invite.guardName ?? "this guard"}?`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Cancel invite",
        style: "destructive",
        onPress: async () => {
          setBusyId(invite.id);
          try {
            await cancelInvitation(invite.id);
            await load();
          } catch (e) {
            Alert.alert("Couldn't cancel", e instanceof Error ? e.message : "Please try again.");
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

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
            invites.map((i) => {
              const expiry = expiresLabel(i.expires_at);
              return (
                <View key={i.id} style={styles.row}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{(i.guardName ?? "?").charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{i.guardName ?? "Guard"}</Text>
                    <Text style={styles.meta}>
                      {i.role ?? "Security Guard"}
                      {i.city ? ` · ${i.city}` : ""}
                      {i.hourly_rate ? ` · ${formatGBP(i.hourly_rate / 100)}/hr` : ""}
                    </Text>
                    {i.skills.length > 0 ? (
                      <Text style={styles.skills} numberOfLines={1}>
                        {i.skills.slice(0, 3).join(" · ")}
                      </Text>
                    ) : null}
                    <Text style={styles.time}>
                      Sent {formatDateTime(i.created_at)}
                      {expiry ? ` · ${expiry}` : ""}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={[styles.resendBtn, busyId === i.id && { opacity: 0.5 }]}
                      onPress={() => onResend(i)}
                      disabled={busyId === i.id}
                    >
                      <Text style={styles.resendText}>{busyId === i.id ? "…" : "Resend"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.cancelBtn, busyId === i.id && { opacity: 0.5 }]}
                      onPress={() => onCancel(i)}
                      disabled={busyId === i.id}
                    >
                      <Text style={styles.cancelText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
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
  skills: { ...typography.captionMuted, color: colors.textSecondary, marginTop: 2 },
  time: { ...typography.captionMuted, color: colors.textMuted, marginTop: 2 },
  cancelBtn: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.error },
  cancelText: { ...typography.caption, color: colors.errorLight, fontWeight: "700" },
  actions: { alignItems: "flex-end", gap: spacing.xs },
  resendBtn: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: colors.accentSoft },
  resendText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
});
