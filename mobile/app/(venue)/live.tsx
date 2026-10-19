import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import {
  VENUE_TAB_BAR_SPACE,
  VenueScreenHeader,
} from "../../components/venue/VenueChrome";
import { useVenueId } from "../../hooks/useVenueId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  fetchNotifications,
  formatTime,
  isShiftLiveNow,
  shiftStatusMeta,
  type AgencyNotification,
} from "../../lib/agency";
import { isSosNotification } from "../../lib/agency/attentionInbox";
import {
  fetchVenueLiveShifts,
  type VenueLiveShift,
} from "../../lib/venue/queries";
import { fetchApi } from "../../lib/api";
import { supabase } from "../../lib/supabase";

const TAB_BAR_SPACE = VENUE_TAB_BAR_SPACE;

const DONE_SHIFT = new Set(["completed", "cancelled", "no_show", "checked_out"]);

function isUnfilledTonight(s: VenueLiveShift) {
  return !s.personnel_id && !DONE_SHIFT.has((s.status || "").toLowerCase());
}

export default function VenueLive() {
  const { venueId, userId } = useVenueId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shifts, setShifts] = useState<VenueLiveShift[]>([]);
  const [sosNotes, setSosNotes] = useState<AgencyNotification[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [selfieUrls, setSelfieUrls] = useState<Record<string, string>>({});

  const loadSelfieUrls = useCallback(async (rows: VenueLiveShift[]) => {
    const pending = rows.filter(
      (s) =>
        s.check_in_method === "selfie" &&
        s.status === "checked_in" &&
        s.check_in_selfie_review_status === "pending",
    );
    if (pending.length === 0 || !supabase) {
      setSelfieUrls({});
      return;
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    const next: Record<string, string> = {};
    await Promise.all(
      pending.map(async (s) => {
        try {
          const res = await fetchApi(
            `/api/shifts/checkin-selfie/review?shift_id=${encodeURIComponent(s.id)}`,
            { headers: { Authorization: `Bearer ${session.access_token}` } },
          );
          if (!res.ok) return;
          const data = await res.json();
          if (data?.url) next[s.id] = data.url as string;
        } catch {
          /* ignore */
        }
      }),
    );
    setSelfieUrls(next);
  }, []);

  const load = useCallback(async () => {
    if (!venueId) return;
    try {
      const [live, notes] = await tracked(
        Promise.all([
          fetchVenueLiveShifts(venueId),
          userId ? fetchNotifications(userId, 40) : Promise.resolve([] as AgencyNotification[]),
        ]),
      );
      setShifts(live);
      setSosNotes(notes.filter((n) => isSosNotification(n) && !n.is_read));
      await loadSelfieUrls(live);
    } catch (err) {
      // Hold last known state: blanking live ops mid-event reads as "nobody on
      // the door", which is never the right thing to show a venue.
      reportError("Venue live ops load failed", err);
    } finally {
      setLoading(false);
    }
  }, [venueId, userId, loadSelfieUrls]);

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

  const handleSelfieReview = useCallback(
    async (shiftId: string, decision: "confirm" | "reject") => {
      if (!supabase) return;
      if (decision === "reject") {
        const ok = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "Reject selfie?",
            "The guard will be unchecked in and must take a new photo.",
            [
              { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
              { text: "Reject", style: "destructive", onPress: () => resolve(true) },
            ],
          );
        });
        if (!ok) return;
      }
      setReviewingId(shiftId);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
          Alert.alert("Error", "Please log in again");
          return;
        }
        const res = await fetchApi("/api/shifts/checkin-selfie/review", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ shift_id: shiftId, decision }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          Alert.alert("Error", data.error || "Could not update review");
          return;
        }
        if (decision === "confirm") {
          Alert.alert(
            "Check-in accepted",
            "Selfie matched. After they check out, approve their hours here to release pay.",
          );
        }
        await load();
      } catch (e: any) {
        Alert.alert("Error", e?.message || "Review failed");
      } finally {
        setReviewingId(null);
      }
    },
    [load],
  );

  const handleApproveHours = useCallback(
    async (shiftId: string) => {
      if (!supabase) return;
      const ok = await new Promise<boolean>((resolve) => {
        Alert.alert(
          "Approve hours?",
          "This confirms attendance and releases the guard's pay for this shift.",
          [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Approve & pay", onPress: () => resolve(true) },
          ],
        );
      });
      if (!ok) return;
      setReviewingId(shiftId);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
          Alert.alert("Error", "Please log in again");
          return;
        }
        const res = await fetchApi("/api/shifts/confirm", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ shift_id: shiftId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          Alert.alert("Error", data.error || "Could not approve hours");
          return;
        }
        Alert.alert("Approved", "Pay will process on the next weekly payout.");
        await load();
      } catch (e: any) {
        Alert.alert("Error", e?.message || "Approve failed");
      } finally {
        setReviewingId(null);
      }
    },
    [load],
  );

  const onSite = shifts.filter((s) => s.status === "checked_in");
  const overdue = shifts.filter(
    (s) => s.status !== "checked_in" && isShiftLiveNow(s.scheduled_start, s.scheduled_end),
  );
  const upcoming = shifts.filter(
    (s) => s.status !== "checked_in" && !isShiftLiveNow(s.scheduled_start, s.scheduled_end),
  );

  // Live tonight only cares about *this window* — not every historic booking
  // that still has an empty slot from weeks ago.
  const unfilledTonight = shifts.filter(isUnfilledTonight);
  const pendingSelfies = onSite.filter(
    (s) =>
      s.check_in_method === "selfie" && s.check_in_selfie_review_status === "pending",
  );
  const awaitingPay = shifts.filter(
    (s) => s.status === "checked_out" && !s.venue_confirmed,
  );

  return (
    <View style={styles.container}>
      <VenueScreenHeader
        eyebrow="Live ops"
        title="Live tonight"
        subtitle="Who's on your door right now"
        action={
          <TouchableOpacity style={styles.inboxBtn} onPress={() => router.push("/venue/attention")}>
            <Text style={styles.inboxBtnText}>🔔 Inbox</Text>
          </TouchableOpacity>
        }
      />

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
          {sosNotes.length > 0 && (
            <TouchableOpacity
              style={styles.sosCard}
              activeOpacity={0.85}
              onPress={() => {
                const sosId = sosNotes[0]?.data?.sos_id;
                router.push(sosId ? (`/venue/sos/${sosId}` as never) : ("/venue/attention" as never));
              }}
            >
              <Text style={styles.sosIcon}>🆘</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.sosTitle}>
                  {sosNotes.length} active SOS alert{sosNotes.length !== 1 ? "s" : ""}
                </Text>
                <Text style={styles.sosMeta}>Tap to respond</Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </TouchableOpacity>
          )}

          {pendingSelfies.length > 0 && (
            <View style={styles.selfieBanner}>
              <Text style={styles.selfieBannerTitle}>
                {pendingSelfies.length} selfie{pendingSelfies.length !== 1 ? "s" : ""} to confirm
              </Text>
              <Text style={styles.selfieBannerMeta}>
                Open a check-in below to confirm the photo or reject to undo check-in
              </Text>
            </View>
          )}

          {unfilledTonight.length > 0 && (
            <TouchableOpacity
              style={styles.attentionCard}
              activeOpacity={0.85}
              onPress={() => router.push("/(venue)/bookings")}
            >
              <Text style={styles.attentionIcon}>⚠️</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.attentionTitle}>
                  {unfilledTonight.length === 1
                    ? "1 shift still needs a guard"
                    : `${unfilledTonight.length} shifts still need a guard`}
                </Text>
                <Text style={styles.attentionMeta}>
                  Tonight's window only — tap to fill cover
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </TouchableOpacity>
          )}

          {overdue.length > 0 && (
            <TouchableOpacity
              style={styles.overdueCard}
              activeOpacity={0.85}
              onPress={() => router.push("/venue/attention")}
            >
              <Text style={styles.attentionIcon}>⏰</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.attentionTitle}>
                  {overdue.length} due on site
                </Text>
                <Text style={styles.attentionMeta}>Shift window open — not checked in yet</Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </TouchableOpacity>
          )}

          <Section title={`On site (${onSite.length})`}>
            {onSite.length === 0 ? (
              <Text style={styles.emptyText}>Nobody checked in right now.</Text>
            ) : (
              onSite.map((s) => (
                <LiveRow
                  key={s.id}
                  shift={s}
                  selfieUrl={selfieUrls[s.id]}
                  reviewing={reviewingId === s.id}
                  onSelfieReview={handleSelfieReview}
                />
              ))
            )}
          </Section>

          {awaitingPay.length > 0 && (
            <Section title={`Approve pay (${awaitingPay.length})`}>
              {awaitingPay.map((s) => (
                <LiveRow
                  key={s.id}
                  shift={s}
                  reviewing={reviewingId === s.id}
                  onApproveHours={handleApproveHours}
                />
              ))}
            </Section>
          )}

          {overdue.length > 0 && (
            <Section title={`Due on site (${overdue.length})`}>
              {overdue.map((s) => (
                <LiveRow key={s.id} shift={s} />
              ))}
            </Section>
          )}

          <Section title={`Upcoming (${upcoming.length})`}>
            {upcoming.length === 0 ? (
              <Text style={styles.emptyText}>Nothing scheduled in the next 24 hours.</Text>
            ) : (
              upcoming.map((s) => (
                <LiveRow key={s.id} shift={s} />
              ))
            )}
          </Section>
        </ScrollView>
      )}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: spacing.xl }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function LiveRow({
  shift,
  selfieUrl,
  reviewing,
  onSelfieReview,
  onApproveHours,
}: {
  shift: VenueLiveShift;
  selfieUrl?: string;
  reviewing?: boolean;
  onSelfieReview?: (shiftId: string, decision: "confirm" | "reject") => void;
  onApproveHours?: (shiftId: string) => void;
}) {
  const meta = shiftStatusMeta(shift.status);
  const needsSelfieReview =
    shift.check_in_method === "selfie" &&
    shift.status === "checked_in" &&
    shift.check_in_selfie_review_status === "pending" &&
    onSelfieReview;
  const needsPayApprove =
    shift.status === "checked_out" && !shift.venue_confirmed && onApproveHours;

  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={{ flex: 1 }}
        activeOpacity={0.8}
        onPress={() => shift.booking_id && router.push(`/booking-manage?id=${shift.booking_id}`)}
      >
        <Text style={styles.rowName} numberOfLines={1}>
          {shift.guardName ?? "Unassigned"}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {shift.event_name ?? "Shift"} · {shift.role ?? "Guard"}
        </Text>
        <Text style={styles.rowTime}>
          {formatTime(shift.scheduled_start)} – {formatTime(shift.scheduled_end)}
          {shift.site_label ? ` · ${shift.site_label}` : ""}
        </Text>
        {needsPayApprove && shift.total_pay != null ? (
          <Text style={styles.rowTime}>
            {shift.hours_worked != null ? `${Number(shift.hours_worked).toFixed(1)} hrs · ` : ""}
            £{Number(shift.total_pay).toFixed(2)} to approve
          </Text>
        ) : null}
      </TouchableOpacity>
      <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
        <Text style={[styles.statusText, { color: meta.color }]}>
          {needsSelfieReview ? "Selfie" : needsPayApprove ? "Pay" : meta.label}
        </Text>
      </View>

      {needsSelfieReview ? (
        <View style={styles.selfieReview}>
          {selfieUrl ? (
            <Image source={{ uri: selfieUrl }} style={styles.selfieImage} />
          ) : (
            <Text style={styles.selfieLoading}>Loading photo…</Text>
          )}
          <View style={styles.selfieActions}>
            <TouchableOpacity
              style={[styles.selfieBtn, styles.selfieConfirm]}
              disabled={!!reviewing}
              onPress={() => onSelfieReview?.(shift.id, "confirm")}
            >
              {reviewing ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Text style={styles.selfieBtnText}>Confirm</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.selfieBtn, styles.selfieReject]}
              disabled={!!reviewing}
              onPress={() => onSelfieReview?.(shift.id, "reject")}
            >
              <Text style={[styles.selfieBtnText, { color: colors.errorLight }]}>Reject</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {needsPayApprove ? (
        <TouchableOpacity
          style={[styles.selfieBtn, styles.selfieConfirm, { marginTop: spacing.md }]}
          disabled={!!reviewing}
          onPress={() => onApproveHours?.(shift.id)}
        >
          {reviewing ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <Text style={styles.selfieBtnText}>Approve hours & release pay</Text>
          )}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  inboxBtn: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  inboxBtnText: { ...typography.label, color: colors.accent },
  sectionTitle: {
    ...typography.label,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  sosCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.errorSoft,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  sosIcon: { fontSize: 22 },
  sosTitle: { ...typography.titleCard, color: colors.errorLight },
  sosMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  overdueCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  attentionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  attentionIcon: { fontSize: 22 },
  attentionTitle: { ...typography.titleCard, color: colors.text },
  attentionMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  chevron: { ...typography.title, color: colors.textMuted },
  selfieBanner: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  selfieBannerTitle: { ...typography.titleCard, color: colors.warningLight },
  selfieBannerMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  row: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowName: { ...typography.titleCard, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  rowTime: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  statusBadge: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  statusText: { ...typography.captionMuted, fontWeight: "700" },
  selfieReview: { marginTop: spacing.md, gap: spacing.sm },
  selfieImage: {
    width: "100%",
    height: 200,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceElevated,
  },
  selfieLoading: { ...typography.caption, color: colors.textMuted },
  selfieActions: { flexDirection: "row", gap: spacing.sm },
  selfieBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    minHeight: 40,
  },
  selfieConfirm: { backgroundColor: colors.success },
  selfieReject: {
    backgroundColor: colors.errorSoft,
    borderWidth: 1,
    borderColor: colors.error,
  },
  selfieBtnText: { ...typography.label, color: colors.textInverse, fontWeight: "700" },
});
