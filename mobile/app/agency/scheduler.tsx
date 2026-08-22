import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { Avatar } from "../../components/ui/Avatar";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import {
  assignShift,
  unassignShift,
  fetchRoster,
  fetchSchedulerBookings,
  fetchShiftAssignments,
  formatTime,
  type RosterGuard,
  type SchedulerBooking,
  type SchedulerShift,
  type ShiftAssignmentRow,
} from "../../lib/agency";
import { roleLabel } from "../../lib/roles";

type SlotStatus = "unassigned" | "awaiting" | "confirmed" | "declined";

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function slotState(
  shift: SchedulerShift,
  assignments: Map<string, ShiftAssignmentRow[]>,
  rosterById: Map<string, RosterGuard>,
): { status: SlotStatus; guardName: string | null } {
  if (shift.personnel_id) {
    const guardName = rosterById.get(shift.personnel_id)?.display_name ?? "Assigned guard";
    return { status: shift.status === "accepted" ? "confirmed" : "awaiting", guardName };
  }
  const declined = (assignments.get(shift.id) ?? []).some((a) => a.status === "declined");
  return { status: declined ? "declined" : "unassigned", guardName: null };
}

const STATUS_STYLE: Record<SlotStatus, { bg: string; color: string; label: string }> = {
  unassigned: { bg: colors.warningSoft, color: colors.warning, label: "Open" },
  awaiting: { bg: colors.accentSoft, color: colors.accent, label: "Awaiting" },
  confirmed: { bg: colors.successSoft, color: colors.success, label: "Confirmed" },
  declined: { bg: colors.errorSoft ?? "rgba(220,38,38,0.12)", color: colors.errorLight, label: "Declined" },
};

export default function Scheduler() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookings, setBookings] = useState<SchedulerBooking[]>([]);
  const [assignments, setAssignments] = useState<Map<string, ShiftAssignmentRow[]>>(new Map());
  const [roster, setRoster] = useState<RosterGuard[]>([]);
  const [selectedDate, setSelectedDate] = useState(toDateStr(new Date()));
  const [assignFor, setAssignFor] = useState<SchedulerShift | null>(null);
  const [busyShiftId, setBusyShiftId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!agencyId) return;
    const [books, guards] = await Promise.all([fetchSchedulerBookings(agencyId), fetchRoster(agencyId)]);
    setBookings(books);
    setRoster(guards);
    const shiftIds = books.flatMap((b) => b.shifts.map((s) => s.id));
    setAssignments(await fetchShiftAssignments(shiftIds));
    setLoading(false);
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

  const rosterById = useMemo(() => new Map(roster.map((g) => [g.id, g])), [roster]);

  const allShifts = useMemo(() => bookings.flatMap((b) => b.shifts), [bookings]);
  const counts = useMemo(
    () => ({
      total: allShifts.length,
      unassigned: allShifts.filter((s) => !s.personnel_id).length,
      awaiting: allShifts.filter((s) => s.personnel_id && s.status !== "accepted").length,
      confirmed: allShifts.filter((s) => s.personnel_id && s.status === "accepted").length,
    }),
    [allShifts],
  );

  const dateOptions = useMemo(() => {
    const set = new Set(bookings.map((b) => b.event_date));
    const today = toDateStr(new Date());
    set.add(today);
    return [...set].sort();
  }, [bookings]);

  const bookingsForDate = useMemo(
    () => bookings.filter((b) => b.event_date === selectedDate),
    [bookings, selectedDate],
  );

  const onAssign = async (guard: RosterGuard) => {
    const shift = assignFor;
    setAssignFor(null);
    if (!shift) return;
    setBusyShiftId(shift.id);
    try {
      await assignShift(shift.id, guard.id);
      await load();
    } catch (e) {
      Alert.alert("Couldn't assign", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusyShiftId(null);
    }
  };

  const onUnassign = (shift: SchedulerShift) => {
    Alert.alert("Remove guard?", "This slot will be open again on your roster.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          setBusyShiftId(shift.id);
          try {
            await unassignShift(shift.id);
            await load();
          } catch (e) {
            Alert.alert("Couldn't remove", e instanceof Error ? e.message : "Please try again.");
          } finally {
            setBusyShiftId(null);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => backOr(AGENCY_HOME)} style={styles.back}>
            <Text style={styles.link}>← Back</Text>
          </TouchableOpacity>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Scheduler</Text>
              <Text style={styles.sub}>Week view · assign roster guards to open slots</Text>
            </View>
            <TouchableOpacity style={styles.createBtn} onPress={() => router.push("/agency/post-job")}>
              <Text style={styles.createBtnText}>+ Post job</Text>
            </TouchableOpacity>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        ) : (
          <>
            <View style={styles.statsRow}>
              <Stat label="Total" value={counts.total} />
              <Stat label="Open" value={counts.unassigned} warn={counts.unassigned > 0} />
              <Stat label="Awaiting" value={counts.awaiting} />
              <Stat label="Confirmed" value={counts.confirmed} />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateStrip}>
              {dateOptions.map((d) => {
                const active = d === selectedDate;
                const open = bookings
                  .filter((b) => b.event_date === d)
                  .flatMap((b) => b.shifts)
                  .filter((s) => !s.personnel_id).length;
                return (
                  <TouchableOpacity
                    key={d}
                    style={[styles.dateChip, active && styles.dateChipActive]}
                    onPress={() => setSelectedDate(d)}
                  >
                    <Text style={[styles.dateChipDay, active && styles.dateChipTextActive]}>
                      {new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short" })}
                    </Text>
                    <Text style={[styles.dateChipDate, active && styles.dateChipTextActive]}>
                      {new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </Text>
                    {open > 0 ? <Text style={styles.dateChipOpen}>{open} open</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {bookingsForDate.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Nothing scheduled</Text>
                <Text style={styles.emptyText}>No shifts on this day. Post a job or schedule roster cover.</Text>
                <TouchableOpacity style={styles.emptyBtn} onPress={() => router.push("/agency/post-job")}>
                  <Text style={styles.emptyBtnText}>Post a job</Text>
                </TouchableOpacity>
              </View>
            ) : (
              bookingsForDate.map((booking) => (
                <View key={booking.id} style={styles.bookingCard}>
                  <TouchableOpacity onPress={() => router.push(`/agency/booking/${booking.id}`)}>
                    <Text style={styles.bookingName}>{booking.event_name}</Text>
                    <Text style={styles.bookingMeta}>
                      {formatTime(booking.start_time)} – {formatTime(booking.end_time)}
                      {booking.self_managed ? " · Roster" : " · Board"}
                    </Text>
                  </TouchableOpacity>
                  {(booking.shifts ?? []).map((shift) => {
                    const state = slotState(shift, assignments, rosterById);
                    const st = STATUS_STYLE[state.status];
                    const busy = busyShiftId === shift.id;
                    return (
                      <View key={shift.id} style={styles.shiftRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.shiftRole}>{roleLabel(shift.role) ?? shift.role}</Text>
                          <Text style={styles.shiftTime}>
                            {formatTime(shift.scheduled_start)} – {formatTime(shift.scheduled_end)}
                          </Text>
                          {state.guardName ? <Text style={styles.shiftGuard}>{state.guardName}</Text> : null}
                        </View>
                        <View style={[styles.badge, { backgroundColor: st.bg }]}>
                          <Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text>
                        </View>
                        {shift.personnel_id ? (
                          <TouchableOpacity style={styles.actionBtn} onPress={() => onUnassign(shift)} disabled={busy}>
                            <Text style={styles.actionText}>{busy ? "…" : "Remove"}</Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity style={styles.actionBtnPrimary} onPress={() => setAssignFor(shift)} disabled={busy}>
                            <Text style={styles.actionTextPrimary}>{busy ? "…" : "Assign"}</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>

      <Modal visible={Boolean(assignFor)} animationType="slide" transparent onRequestClose={() => setAssignFor(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Assign guard</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {roster.length === 0 ? (
                <Text style={styles.muted}>No roster guards. Invite staff from Team first.</Text>
              ) : (
                roster.map((g) => (
                  <TouchableOpacity key={g.id} style={styles.guardPick} onPress={() => onAssign(g)}>
                    <Avatar name={g.display_name} avatarUrl={g.avatar_url} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.guardName}>{g.display_name}</Text>
                      <Text style={styles.guardMeta}>
                        Shield {g.shield_score ?? 0}
                        {g.is_available ? " · Available" : ""}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <TouchableOpacity style={styles.modalClose} onPress={() => setAssignFor(null)}>
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <View style={[styles.stat, warn && { borderColor: colors.warning }]}>
      <Text style={[styles.statValue, warn && { color: colors.warning }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.lg },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  headerRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  title: { ...typography.display, color: colors.text },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4, maxWidth: 240 },
  createBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md },
  createBtnText: { ...typography.caption, color: colors.textInverse, fontWeight: "700" },
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.md },
  stat: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, alignItems: "center" },
  statValue: { ...typography.title, color: colors.text },
  statLabel: { ...typography.captionMuted, color: colors.textMuted },
  dateStrip: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.md },
  dateChip: {
    minWidth: 72,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
  },
  dateChipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  dateChipDay: { ...typography.captionMuted, color: colors.textMuted, fontWeight: "700" },
  dateChipDate: { ...typography.caption, color: colors.text, marginTop: 2 },
  dateChipTextActive: { color: colors.accent },
  dateChipOpen: { ...typography.captionMuted, color: colors.warning, marginTop: 4, fontSize: 10 },
  emptyCard: { marginHorizontal: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, alignItems: "center" },
  emptyTitle: { ...typography.title, color: colors.text },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center", marginTop: spacing.xs, marginBottom: spacing.lg },
  emptyBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.md },
  emptyBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
  bookingCard: { marginHorizontal: spacing.lg, marginBottom: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  bookingName: { ...typography.titleCard, color: colors.text },
  bookingMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2, marginBottom: spacing.sm },
  shiftRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderMuted },
  shiftRole: { ...typography.body, color: colors.text, fontWeight: "600" },
  shiftTime: { ...typography.caption, color: colors.textMuted },
  shiftGuard: { ...typography.caption, color: colors.accent, marginTop: 2 },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  badgeText: { ...typography.captionMuted, fontWeight: "700" },
  actionBtn: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  actionText: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
  actionBtnPrimary: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: colors.accent },
  actionTextPrimary: { ...typography.caption, color: colors.textInverse, fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg },
  modalTitle: { ...typography.title, color: colors.text, marginBottom: spacing.md },
  muted: { ...typography.bodySmall, color: colors.textMuted, marginBottom: spacing.lg },
  guardPick: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderMuted },
  guardName: { ...typography.body, color: colors.text, fontWeight: "600" },
  guardMeta: { ...typography.caption, color: colors.textMuted },
  modalClose: { marginTop: spacing.md, paddingVertical: spacing.md, alignItems: "center" },
  modalCloseText: { ...typography.body, color: colors.accent, fontWeight: "600" },
});
