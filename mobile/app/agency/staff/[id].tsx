import { useLocalSearchParams, router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../../theme";
import { Avatar } from "../../../components/ui/Avatar";
import { AGENCY_TEAM, backOr } from "../../../lib/navigation";
import { useAgencyId } from "../../../hooks/useAgencyId";
import {
  fetchStaffMember,
  updateStaffMember,
  removeStaffMember,
  shiftStatusMeta,
  formatGBP,
  formatDateTime,
  type StaffDetail,
} from "../../../lib/agency";

export default function StaffDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<StaffDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [commission, setCommission] = useState("");

  const load = useCallback(async () => {
    if (!agencyId || !id) return;
    const d = await fetchStaffMember(agencyId, id);
    setDetail(d);
    setIsActive(d.isActive);
    setCommission(d.commissionRate != null ? String(d.commissionRate) : "");
    setLoading(false);
  }, [agencyId, id]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!detail?.agencyStaffId) return;
    setSaving(true);
    try {
      await updateStaffMember(detail.agencyStaffId, {
        is_active: isActive,
        commission_rate: commission.trim() ? parseFloat(commission) : null,
      });
      setEditing(false);
      await load();
      Alert.alert("Saved", "Staff settings updated.");
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = () => {
    if (!detail?.agencyStaffId || !detail.guard) return;
    Alert.alert(
      "Remove from team?",
      `${detail.guard.display_name} will no longer appear on your roster. This does not delete their Shield account.`,
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setSaving(true);
            try {
              await removeStaffMember(detail.agencyStaffId!);
              router.replace(AGENCY_TEAM);
            } catch (e) {
              Alert.alert("Couldn't remove", e instanceof Error ? e.message : "Please try again.");
            } finally {
              setSaving(false);
            }
          },
        },
      ],
    );
  };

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
      <View style={styles.topRow}>
        <TouchableOpacity onPress={() => backOr(AGENCY_TEAM)} style={styles.back}>
          <Text style={styles.link}>← Team</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setEditing((e) => !e)}>
          <Text style={styles.link}>{editing ? "Cancel" : "Edit"}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.header}>
        <Avatar name={guard.display_name} avatarUrl={guard.avatar_url} size={80} style={{ marginBottom: spacing.md }} />
        <Text style={styles.name}>{guard.display_name}</Text>
        <Text style={styles.sub}>{guard.city ?? "—"}</Text>
        <View style={styles.headerTags}>
          <View style={[styles.pill, { backgroundColor: guard.is_available ? colors.successSoft : colors.surface }]}>
            <Text style={[styles.pillText, { color: guard.is_available ? colors.success : colors.textMuted }]}>
              {guard.is_available ? "Available" : "Unavailable"}
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: detail!.isActive ? colors.accentSoft : colors.warningSoft }]}>
            <Text style={[styles.pillText, { color: detail!.isActive ? colors.accent : colors.warning }]}>
              {detail!.isActive ? "Active on roster" : "Inactive"}
            </Text>
          </View>
        </View>
      </View>

      {editing ? (
        <View style={styles.editCard}>
          <View style={styles.editRow}>
            <Text style={styles.editLabel}>Active on roster</Text>
            <Switch value={isActive} onValueChange={setIsActive} trackColor={{ true: colors.accent }} />
          </View>
          <Text style={styles.editLabel}>Commission override (%)</Text>
          <TextInput
            style={styles.input}
            value={commission}
            onChangeText={setCommission}
            keyboardType="decimal-pad"
            placeholder="Leave blank for agency default"
            placeholderTextColor={colors.textMuted}
          />
          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            <Text style={styles.saveBtnText}>{saving ? "Saving…" : "Save changes"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.removeBtn} onPress={confirmRemove} disabled={saving}>
            <Text style={styles.removeBtnText}>Remove from team</Text>
          </TouchableOpacity>
        </View>
      ) : null}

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
  topRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  back: {},
  link: { ...typography.label, color: colors.accent },
  header: { alignItems: "center", paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  name: { ...typography.title, color: colors.text },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 2 },
  headerTags: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  pill: { paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.full },
  pillText: { ...typography.captionMuted, fontWeight: "700" },
  editCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  editRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  editLabel: { ...typography.label, color: colors.textSecondary, marginBottom: spacing.xs },
  input: {
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.glass,
    color: colors.text,
    marginBottom: spacing.md,
  },
  saveBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: radius.md, alignItems: "center" },
  saveBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
  removeBtn: { marginTop: spacing.md, paddingVertical: 14, borderRadius: radius.md, alignItems: "center", borderWidth: 1, borderColor: colors.error },
  removeBtnText: { ...typography.body, color: colors.errorLight, fontWeight: "600" },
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
