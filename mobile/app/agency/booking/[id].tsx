import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../../theme";
import { Avatar } from "../../../components/ui/Avatar";
import { CallButton } from "../../../components/calling/CallButton";
import { BookingGeofencePreview } from "../../../components/agency/BookingGeofencePreview";
import { AGENCY_BOOKINGS, backOr } from "../../../lib/navigation";
import { useAgencyId } from "../../../hooks/useAgencyId";
import {
  fetchBookingDetail,
  fetchRoster,
  assignShift,
  unassignShift,
  resolveShift,
  cancelShiftSlot,
  cancelBooking,
  updateBooking,
  bookingStatusMeta,
  shiftStatusMeta,
  formatDate,
  formatTime,
  formatGBP,
  isShiftLiveNow,
  type AgencyBooking,
  type AgencyShift,
  type RosterGuard,
} from "../../../lib/agency";
import { staffingStatusMeta } from "../../../lib/agency/bookingLabels";

export default function AgencyBookingDetail() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState<AgencyBooking | null>(null);
  const [shifts, setShifts] = useState<AgencyShift[]>([]);
  const [roster, setRoster] = useState<RosterGuard[]>([]);
  const [assignFor, setAssignFor] = useState<AgencyShift | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editBrief, setEditBrief] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    const [{ booking: b, shifts: s }, r] = await Promise.all([
      fetchBookingDetail(id, agencyId),
      agencyId ? fetchRoster(agencyId) : Promise.resolve([]),
    ]);
    setBooking(b);
    setShifts(s);
    setRoster(r);
    setLoading(false);
  }, [id, agencyId]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwner = booking?.source === "owned";
  const editable = isOwner && booking && ["pending", "confirmed"].includes(booking.status);

  const runAction = useCallback(
    async (fn: () => Promise<unknown>, successMsg?: string) => {
      setBusy(true);
      try {
        await fn();
        await load();
        if (successMsg) Alert.alert("Done", successMsg);
      } catch (e) {
        Alert.alert("Couldn't complete", e instanceof Error ? e.message : "Please try again.");
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const openEdit = () => {
    if (!booking) return;
    setEditName(booking.event_name ?? "");
    setEditBrief(booking.brief_notes ?? "");
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!booking) return;
    setEditOpen(false);
    await runAction(
      () =>
        updateBooking(booking.id, {
          event_name: editName.trim(),
          brief_notes: editBrief.trim() || null,
        }),
      "Booking updated.",
    );
  };

  const onAssign = useCallback(
    (guard: RosterGuard) => {
      const shift = assignFor;
      setAssignFor(null);
      if (!shift) return;
      runAction(() => assignShift(shift.id, guard.id), `${guard.display_name} assigned.`);
    },
    [assignFor, runAction],
  );

  const confirmUnassign = (shift: AgencyShift) =>
    Alert.alert("Remove guard?", `Remove ${shift.guardName ?? "this guard"} from the shift?`, [
      { text: "Keep", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => runAction(() => unassignShift(shift.id), "Guard removed.") },
    ]);

  const confirmCancelShift = (shift: AgencyShift) =>
    Alert.alert("Cancel this slot?", "The guard will be notified.", [
      { text: "Keep", style: "cancel" },
      { text: "Cancel slot", style: "destructive", onPress: () => runAction(() => cancelShiftSlot(shift.id), "Shift slot cancelled.") },
    ]);

  const manageCoverage = (shift: AgencyShift) =>
    Alert.alert("Manage coverage", "This shift is live. What do you want to do?", [
      { text: "Close", style: "cancel" },
      { text: "Close early (pay time worked)", onPress: () => runAction(() => resolveShift(shift.id, "close_early"), "Shift closed early.") },
      { text: "Find urgent cover", onPress: () => runAction(() => resolveShift(shift.id, "find_cover"), "Searching for cover.") },
      { text: "Cancel shift", style: "destructive", onPress: () => runAction(() => resolveShift(shift.id, "cancel"), "Shift resolved.") },
    ]);

  const confirmCancelBooking = () => {
    if (!booking || !isOwner) return;
    Alert.alert("Cancel booking?", "This cancels all open shifts and notifies assigned guards.", [
      { text: "Keep booking", style: "cancel" },
      {
        text: "Cancel booking",
        style: "destructive",
        onPress: () => runAction(() => cancelBooking(booking.id), "Booking cancelled."),
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={[styles.centered, { paddingHorizontal: spacing.xl }]}>
        <Text style={styles.errText}>This booking could not be found.</Text>
        <TouchableOpacity onPress={() => backOr(AGENCY_BOOKINGS)} style={styles.linkBtn}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const meta = bookingStatusMeta(booking.status);
  const staffing = staffingStatusMeta(booking);
  const cancellable = isOwner && (booking.status === "pending" || booking.status === "confirmed");

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: 48 }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_BOOKINGS)} style={styles.back}>
          <Text style={styles.link}>← Bookings</Text>
        </TouchableOpacity>

        <View style={styles.header}>
          <View style={styles.headerTop}>
            <Text style={styles.title}>{booking.event_name ?? "Booking"}</Text>
            <View style={[styles.statusBadge, { backgroundColor: staffing.bg }]}>
              <Text style={[styles.statusText, { color: staffing.color }]}>{staffing.label}</Text>
            </View>
          </View>
          <Text style={styles.headerMeta}>{formatDate(booking.event_date)}</Text>
          {booking.site_label ? <Text style={styles.headerMeta}>📍 {booking.site_label}</Text> : null}
          {booking.site_address_text ? <Text style={styles.headerMetaSmall}>{booking.site_address_text}</Text> : null}

          <View style={styles.headerTags}>
            {booking.source === "staffed" ? <Text style={styles.tagContract}>Venue contract</Text> : null}
            <Text style={booking.self_managed ? styles.tagRoster : styles.tagBoard}>
              {booking.self_managed ? "Roster (self-managed)" : "Job board"}
            </Text>
            {booking.estimated_total ? <Text style={styles.estTotal}>Est. {formatGBP(booking.estimated_total)}</Text> : null}
          </View>

          <View style={styles.statsRow}>
            <Stat label="Staff" value={`${booking.filledShifts}/${booking.totalShifts}`} />
            <Stat label="Status" value={meta.label} />
            {booking.estimated_total ? <Stat label="Est. cost" value={formatGBP(booking.estimated_total)} /> : null}
          </View>

          <View style={styles.quickRow}>
            <TouchableOpacity style={styles.quickBtn} onPress={() => router.push("/agency/mission-control" as never)}>
              <Text style={styles.quickBtnText}>💬 Mission Control</Text>
            </TouchableOpacity>
            {editable ? (
              <TouchableOpacity style={styles.quickBtn} onPress={openEdit}>
                <Text style={styles.quickBtnText}>✏️ Edit details</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {booking.brief_notes ? (
          <View style={styles.briefCard}>
            <Text style={styles.sectionTitle}>Shift brief</Text>
            <Text style={styles.briefText}>{booking.brief_notes}</Text>
          </View>
        ) : editable ? (
          <TouchableOpacity style={styles.briefEmpty} onPress={openEdit}>
            <Text style={styles.briefEmptyText}>+ Add shift brief</Text>
          </TouchableOpacity>
        ) : null}

        <BookingGeofencePreview bookingId={booking.id} editable={Boolean(editable)} />

        <Text style={styles.sectionTitle}>Shifts · {booking.filledShifts}/{booking.totalShifts} filled</Text>

        {shifts.map((s) => {
          const sm = shiftStatusMeta(s.status);
          const live = s.status === "checked_in" || isShiftLiveNow(s.scheduled_start, s.scheduled_end);
          const unfilled = !s.personnel_id && s.status === "pending";
          const assignedNotStarted = s.personnel_id && (s.status === "accepted" || s.status === "offered");
          const canCancelSlot = ["pending", "accepted", "offered"].includes(s.status);

          return (
            <View key={s.id} style={styles.shiftCard}>
              <View style={styles.shiftTop}>
                <Text style={styles.shiftRole}>{s.role ?? "Guard"}</Text>
                <View style={[styles.statusBadge, { backgroundColor: sm.bg }]}>
                  <Text style={[styles.statusText, { color: sm.color }]}>{sm.label}</Text>
                </View>
              </View>
              <Text style={styles.shiftTime}>
                {formatTime(s.scheduled_start)} – {formatTime(s.scheduled_end)}
                {s.hourly_rate ? ` · ${formatGBP(s.hourly_rate)}/hr` : ""}
              </Text>
              <View style={styles.guardRow}>
                {s.personnel_id ? (
                  <>
                    <Avatar name={s.guardName ?? "?"} avatarUrl={s.guardAvatarUrl} size={32} />
                    <Text style={styles.shiftGuard}>{s.guardName ?? "Assigned"}</Text>
                    {s.guardUserId ? (
                      <CallButton
                        userId={s.guardUserId}
                        name={s.guardName ?? "Guard"}
                        role="personnel"
                        bookingId={booking.id}
                        shiftId={s.id}
                        variant="small"
                      />
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.shiftGuard}>Unassigned</Text>
                )}
              </View>

              <View style={styles.shiftActions}>
                {unfilled && <ActionButton label="Assign guard" onPress={() => setAssignFor(s)} disabled={busy} />}
                {assignedNotStarted && (
                  <ActionButton label="Remove" variant="outline" onPress={() => confirmUnassign(s)} disabled={busy} />
                )}
                {live && s.status !== "checked_out" && s.status !== "cancelled" && (
                  <ActionButton label="Manage coverage" variant="warn" onPress={() => manageCoverage(s)} disabled={busy} />
                )}
                {canCancelSlot && !unfilled && isOwner && (
                  <ActionButton label="Cancel slot" variant="danger" onPress={() => confirmCancelShift(s)} disabled={busy} />
                )}
                {(s.status === "checked_in" || s.status === "checked_out") && (
                  <ActionButton label="Track GPS" variant="outline" onPress={() => router.push(`/agency/gps/${s.id}`)} disabled={busy} />
                )}
              </View>
            </View>
          );
        })}

        {cancellable && (
          <TouchableOpacity style={styles.cancelBooking} activeOpacity={0.85} onPress={confirmCancelBooking} disabled={busy}>
            <Text style={styles.cancelBookingText}>Cancel booking</Text>
          </TouchableOpacity>
        )}

        {!isOwner && (
          <Text style={styles.readOnlyNote}>
            This is a venue contract — you can manage shifts your agency staffs, but only the posting agency can edit or cancel the whole booking.
          </Text>
        )}
      </ScrollView>

      {busy && (
        <View style={styles.busyOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      )}

      <Modal visible={editOpen} transparent animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + spacing.lg }]}>
            <Text style={styles.modalTitle}>Edit booking</Text>
            <Text style={styles.fieldLabel}>Event name</Text>
            <TextInput style={styles.field} value={editName} onChangeText={setEditName} placeholderTextColor={colors.textMuted} />
            <Text style={styles.fieldLabel}>Shift brief</Text>
            <TextInput
              style={[styles.field, styles.multiline]}
              value={editBrief}
              onChangeText={setEditBrief}
              multiline
              placeholder="Attire, access, reporting instructions…"
              placeholderTextColor={colors.textMuted}
            />
            <TouchableOpacity style={styles.saveBtn} onPress={saveEdit}>
              <Text style={styles.saveBtnText}>Save changes</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalClose} onPress={() => setEditOpen(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={!!assignFor} transparent animationType="slide" onRequestClose={() => setAssignFor(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Assign a roster guard</Text>
            {roster.length === 0 ? (
              <View style={{ paddingVertical: spacing.xl }}>
                <Text style={styles.emptyText}>No guards on your roster yet.</Text>
                <TouchableOpacity
                  style={styles.inviteBtn}
                  onPress={() => {
                    setAssignFor(null);
                    router.push("/agency/find-staff");
                  }}
                >
                  <Text style={styles.inviteBtnText}>Invite a guard</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 360 }}>
                {roster.map((g) => (
                  <TouchableOpacity key={g.id} style={styles.pickRow} activeOpacity={0.8} onPress={() => onAssign(g)}>
                    <Avatar name={g.display_name} avatarUrl={g.avatar_url} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickName}>{g.display_name}</Text>
                      <Text style={styles.pickMeta}>
                        {g.is_available ? "Available" : "Unavailable"}
                        {g.hourly_rate ? ` · ${formatGBP(g.hourly_rate)}/hr` : ""}
                      </Text>
                    </View>
                    <Text style={styles.link}>Assign</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity style={styles.modalClose} onPress={() => setAssignFor(null)}>
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  variant = "primary",
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "outline" | "danger" | "warn";
  disabled?: boolean;
}) {
  const map = {
    primary: { bg: colors.accent, fg: colors.textInverse, border: colors.accent },
    outline: { bg: "transparent", fg: colors.text, border: colors.border },
    danger: { bg: "transparent", fg: colors.errorLight, border: colors.error },
    warn: { bg: colors.warningSoft, fg: colors.warningLight, border: colors.warning },
  }[variant];
  return (
    <TouchableOpacity
      style={[styles.actionBtn, { backgroundColor: map.bg, borderColor: map.border }, disabled && { opacity: 0.5 }]}
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.actionBtnText, { color: map.fg }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  errText: { ...typography.body, color: colors.text, textAlign: "center" },
  linkBtn: { marginTop: spacing.lg },
  link: { ...typography.label, color: colors.accent },
  back: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  header: { paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  title: { ...typography.display, fontSize: 24, color: colors.text, flex: 1 },
  headerMeta: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 4 },
  headerMetaSmall: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  headerTags: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  tagContract: {
    ...typography.captionMuted,
    color: colors.warningLight,
    backgroundColor: colors.warningSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  tagRoster: {
    ...typography.captionMuted,
    color: colors.secondary,
    backgroundColor: colors.secondarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  tagBoard: {
    ...typography.captionMuted,
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  estTotal: { ...typography.label, color: colors.text },
  statsRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  statLabel: { ...typography.caption, color: colors.textMuted },
  statValue: { ...typography.titleCard, color: colors.text, marginTop: 2 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  quickBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  quickBtnText: { ...typography.label, color: colors.text },
  briefCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  briefText: { ...typography.body, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 22 },
  briefEmpty: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    alignItems: "center",
  },
  briefEmptyText: { ...typography.body, color: colors.accent },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  statusText: { ...typography.captionMuted, fontWeight: "700" },
  sectionTitle: {
    ...typography.label,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  shiftCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  shiftTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  shiftRole: { ...typography.titleCard, color: colors.text },
  shiftTime: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 4 },
  guardRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  shiftGuard: { ...typography.body, color: colors.text, flex: 1 },
  shiftActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  actionBtn: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1 },
  actionBtnText: { ...typography.label, fontWeight: "600" },
  cancelBooking: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: "center",
  },
  cancelBookingText: { ...typography.body, color: colors.errorLight, fontWeight: "600" },
  readOnlyNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    lineHeight: 18,
  },
  busyOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.3)" },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  fieldLabel: { ...typography.label, color: colors.textMuted, marginBottom: spacing.xs, marginTop: spacing.sm },
  field: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    color: colors.text,
    ...typography.body,
  },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  saveBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
  },
  saveBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: colors.backgroundAlt, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg },
  modalHandle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: spacing.lg },
  modalTitle: { ...typography.title, color: colors.text, marginBottom: spacing.md },
  pickRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.borderMuted },
  pickName: { ...typography.titleCard, color: colors.text },
  pickMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  inviteBtn: { marginTop: spacing.lg, backgroundColor: colors.accent, paddingVertical: spacing.md, borderRadius: radius.md, alignItems: "center" },
  inviteBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
  modalClose: { marginTop: spacing.lg, padding: spacing.md, alignItems: "center" },
  modalCloseText: { ...typography.body, color: colors.textMuted },
});
