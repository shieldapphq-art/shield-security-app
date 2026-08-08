/**
 * Cover — fill an empty shift from your phone.
 *
 * The emergency screen: somebody drops out at 21:00 and whoever is on site
 * needs a replacement without opening a laptop. Gaps are ordered by how soon
 * they bite, and each one opens the roster ranked by who can actually work it,
 * with calling and assigning one tap away. Broadcasting to the wider network is
 * the deliberate last resort, below the people you already employ.
 */

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { colors, typography, spacing, radius } from "../../theme";
import { useAgencyId } from "../../hooks/useAgencyId";
import {
  assignShift,
  broadcastToNearbyGuards,
  fetchBroadcastStatuses,
  fetchCoverCandidates,
  fetchCoverGaps,
  formatTime,
  type BroadcastStatus,
  type CoverCandidate,
  type CoverGap,
} from "../../lib/agency";

type Urgency = {
  label: string;
  color: string;
  soft: string;
  /** Live now with nobody on it — the only state that warrants shouting. */
  critical: boolean;
};

function urgencyFor(startIso: string | null): Urgency {
  if (!startIso) {
    return { label: "Unscheduled", color: colors.textMuted, soft: "rgba(255,255,255,0.06)", critical: false };
  }
  const start = new Date(startIso).getTime();
  const mins = Math.round((start - Date.now()) / 60000);

  if (mins <= 0) {
    const late = Math.abs(mins);
    const text = late < 60 ? `${late}m` : `${Math.floor(late / 60)}h ${late % 60}m`;
    return { label: `Uncovered · started ${text} ago`, color: colors.error, soft: colors.errorSoft, critical: true };
  }
  if (mins < 240) {
    const text = mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
    return { label: `Starts in ${text}`, color: colors.warning, soft: colors.warningSoft, critical: false };
  }
  const start24 = new Date(startIso);
  const isToday = start24.toDateString() === new Date().toDateString();
  return {
    label: isToday ? `Today ${formatTime(startIso)}` : start24.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }),
    color: colors.info,
    soft: colors.infoSoft,
    critical: false,
  };
}

function rateText(rate: number | null): string {
  return rate ? `£${Number(rate).toFixed(2)}/hr` : "Rate TBC";
}

function agoText(iso: string | null): string {
  if (!iso) return "";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function expiryText(iso: string | null): string | null {
  if (!iso) return null;
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (mins <= 0) return "offers expired";
  if (mins < 60) return `expires in ${mins}m`;
  return `expires in ${Math.floor(mins / 60)}h`;
}

export default function AgencyCover() {
  const insets = useSafeAreaInsets();
  const { agencyId, ready } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [gaps, setGaps] = useState<CoverGap[]>([]);
  const [broadcasts, setBroadcasts] = useState<Record<string, BroadcastStatus>>({});

  const [activeGap, setActiveGap] = useState<CoverGap | null>(null);
  const [candidates, setCandidates] = useState<CoverCandidate[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);

  const load = useCallback(async () => {
    if (!agencyId) return;
    try {
      const next = await fetchCoverGaps(agencyId);
      setGaps(next);

      // Best-effort: knowing a broadcast already went out is useful, but not
      // worth blocking the gap list over if the API is unreachable.
      try {
        const bookingIds = next.map((g) => g.bookingId).filter((id): id is string => Boolean(id));
        setBroadcasts(await fetchBroadcastStatuses(bookingIds));
      } catch {
        // leave whatever we already knew in place
      }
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

  const openGap = useCallback(
    async (gap: CoverGap) => {
      if (!agencyId || !gap.start || !gap.end) return;
      setActiveGap(gap);
      setCandidates([]);
      setCandidatesLoading(true);
      try {
        setCandidates(await fetchCoverCandidates(agencyId, gap.start, gap.end));
      } catch {
        Alert.alert("Could not load your roster", "Check your connection and try again.");
      } finally {
        setCandidatesLoading(false);
      }
    },
    [agencyId],
  );

  const closeGap = useCallback(() => {
    setActiveGap(null);
    setCandidates([]);
  }, []);

  const call = useCallback((candidate: CoverCandidate) => {
    if (!candidate.phone) {
      Alert.alert("No number", `${candidate.name} has no phone number on their profile.`);
      return;
    }
    Linking.openURL(`tel:${candidate.phone}`).catch(() => {
      Alert.alert("Could not start call", candidate.phone ?? "");
    });
  }, []);

  const assign = useCallback(
    (gap: CoverGap, candidate: CoverCandidate) => {
      const confirm = async () => {
        setBusyId(candidate.personnelId);
        try {
          await assignShift(gap.shiftId, candidate.personnelId);
          closeGap();
          await load();
          Alert.alert("Cover confirmed", `${candidate.name} has been assigned and notified.`);
        } catch (e: any) {
          Alert.alert("Could not assign", e?.message || "Please try again.");
        } finally {
          setBusyId(null);
        }
      };

      Alert.alert(
        `Assign ${candidate.name}?`,
        candidate.clash
          ? `They are already booked on ${candidate.clash.eventName ?? "another shift"} at this time. Assigning anyway will double-book them.`
          : `They'll be notified straight away for ${gap.eventName ?? "this shift"}.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: candidate.clash ? "Double-book anyway" : "Assign",
            style: candidate.clash ? "destructive" : "default",
            onPress: confirm,
          },
        ],
      );
    },
    [closeGap, load],
  );

  const broadcast = useCallback(
    (gap: CoverGap) => {
      const bookingId = gap.bookingId;
      if (!bookingId) {
        Alert.alert("Not on the board", "This shift has no booking attached, so it can't be broadcast.");
        return;
      }
      const prior = broadcasts[bookingId];

      const send = async () => {
        setBroadcasting(true);
        try {
          const res = await broadcastToNearbyGuards(bookingId);
          const notified = res?.guards_notified ?? 0;

          // Record it straight away so the button locks before the refresh lands.
          setBroadcasts((prev) => ({
            ...prev,
            [bookingId]: {
              last_sent_at: new Date().toISOString(),
              guards_notified: notified || prev[bookingId]?.guards_notified || 0,
              pending: notified || prev[bookingId]?.pending || 0,
              expires_at: prev[bookingId]?.expires_at ?? null,
            },
          }));

          Alert.alert(
            "Broadcast sent",
            notified > 0
              ? `${notified} nearby ${notified === 1 ? "guard has" : "guards have"} been notified. You'll be told as soon as somebody claims it — no need to send again.`
              : "No nearby guards matched this shift. Try calling your roster, or widen the search from the web app.",
          );

          try {
            const fresh = await fetchBroadcastStatuses([bookingId]);
            if (fresh[bookingId]) setBroadcasts((prev) => ({ ...prev, ...fresh }));
          } catch {
            // the optimistic value is good enough until the next refresh
          }
        } catch (e: any) {
          Alert.alert("Could not broadcast", e?.message || "Please try again.");
        } finally {
          setBroadcasting(false);
        }
      };

      if (prior?.last_sent_at) {
        Alert.alert(
          "Already broadcast",
          `This shift went out to ${prior.guards_notified} ${prior.guards_notified === 1 ? "guard" : "guards"} ${agoText(prior.last_sent_at)}.${prior.pending > 0 ? ` ${prior.pending} still have it open.` : ""} Sending again will notify them a second time.`,
          [
            { text: "Leave it", style: "cancel" },
            { text: "Send again", style: "destructive", onPress: send },
          ],
        );
        return;
      }

      Alert.alert(
        "Broadcast to nearby guards?",
        "Verified guards near the site get a push notification and can claim this shift. Use this when nobody on your roster can cover it.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Broadcast", onPress: send },
        ],
      );
    },
    [broadcasts],
  );

  if (!ready || loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  const critical = gaps.filter((g) => urgencyFor(g.start).critical).length;

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_HOME)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Cover</Text>
        <Text style={styles.subtitle}>
          {gaps.length === 0
            ? "Every shift is filled"
            : `${gaps.length} unfilled ${gaps.length === 1 ? "shift" : "shifts"}${critical > 0 ? ` · ${critical} live now` : ""}`}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {gaps.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Nothing to cover</Text>
            <Text style={styles.emptyText}>
              Every scheduled shift has a guard on it. Gaps appear here the moment somebody is
              unassigned or a new shift is created without anyone allocated.
            </Text>
          </View>
        ) : (
          gaps.map((gap) => {
            const u = urgencyFor(gap.start);
            const sent = gap.bookingId ? broadcasts[gap.bookingId] : undefined;
            return (
              <TouchableOpacity
                key={gap.shiftId}
                style={[styles.gapCard, u.critical && styles.gapCardCritical]}
                activeOpacity={0.85}
                onPress={() => openGap(gap)}
              >
                <View style={[styles.urgencyPill, { backgroundColor: u.soft }]}>
                  <Text style={[styles.urgencyText, { color: u.color }]}>{u.label}</Text>
                </View>
                <Text style={styles.gapEvent} numberOfLines={1}>
                  {gap.eventName ?? "Shift"}
                </Text>
                {gap.siteLabel ? (
                  <Text style={styles.gapSite} numberOfLines={1}>
                    {gap.siteLabel}
                  </Text>
                ) : null}
                <Text style={styles.gapMeta}>
                  {gap.start ? formatTime(gap.start) : "—"} – {gap.end ? formatTime(gap.end) : "—"}
                  {gap.role ? ` · ${gap.role}` : ""} · {rateText(gap.hourlyRate)}
                </Text>
                {sent?.last_sent_at ? (
                  <Text style={styles.gapBroadcast}>
                    ✓ Broadcast {agoText(sent.last_sent_at)} · {sent.guards_notified}{" "}
                    {sent.guards_notified === 1 ? "guard" : "guards"} notified
                  </Text>
                ) : null}
                <Text style={styles.gapCta}>Find cover →</Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <Modal visible={activeGap !== null} animationType="slide" transparent onRequestClose={closeGap}>
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle} numberOfLines={1}>
                  {activeGap?.eventName ?? "Shift"}
                </Text>
                <Text style={styles.sheetSub} numberOfLines={1}>
                  {activeGap?.start ? formatTime(activeGap.start) : "—"} –{" "}
                  {activeGap?.end ? formatTime(activeGap.end) : "—"}
                  {activeGap?.siteLabel ? ` · ${activeGap.siteLabel}` : ""}
                </Text>
              </View>
              <TouchableOpacity onPress={closeGap} style={styles.sheetClose}>
                <Text style={styles.sheetCloseText}>Done</Text>
              </TouchableOpacity>
            </View>

            {candidatesLoading ? (
              <View style={{ padding: spacing.xl }}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ paddingBottom: spacing.md }}>
                {candidates.length === 0 ? (
                  <Text style={styles.sheetEmpty}>
                    Nobody is on your roster yet. Broadcast to the network or invite staff from the
                    Team tab.
                  </Text>
                ) : (
                  candidates.map((c) => (
                    <View key={c.personnelId} style={styles.candidateRow}>
                      <View style={{ flex: 1 }}>
                        <View style={styles.candidateNameRow}>
                          <Text style={styles.candidateName} numberOfLines={1}>
                            {c.name}
                          </Text>
                          {c.clash ? (
                            <View style={[styles.tag, { backgroundColor: colors.errorSoft }]}>
                              <Text style={[styles.tagText, { color: colors.errorLight }]}>Booked</Text>
                            </View>
                          ) : c.markedAvailable ? (
                            <View style={[styles.tag, { backgroundColor: colors.successSoft }]}>
                              <Text style={[styles.tagText, { color: colors.successLight }]}>Available</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.candidateMeta} numberOfLines={1}>
                          {c.clash
                            ? `On ${c.clash.eventName ?? "another shift"}`
                            : [
                                c.shieldScore != null ? `Score ${Math.round(c.shieldScore)}` : null,
                                c.city,
                                c.hourlyRate ? rateText(c.hourlyRate) : null,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "On your roster"}
                        </Text>
                      </View>

                      <TouchableOpacity style={styles.callBtn} onPress={() => call(c)} activeOpacity={0.8}>
                        <Text style={styles.callBtnText}>Call</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.assignBtn, c.clash && styles.assignBtnMuted]}
                        onPress={() => activeGap && assign(activeGap, c)}
                        activeOpacity={0.8}
                        disabled={busyId !== null}
                      >
                        {busyId === c.personnelId ? (
                          <ActivityIndicator size="small" color="#04140f" />
                        ) : (
                          <Text style={styles.assignBtnText}>Assign</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            {(() => {
              const sent = activeGap?.bookingId ? broadcasts[activeGap.bookingId] : undefined;
              const expiry = expiryText(sent?.expires_at ?? null);

              if (sent?.last_sent_at) {
                return (
                  <View style={styles.sentPanel}>
                    <Text style={styles.sentTitle}>
                      ✓ Broadcast sent {agoText(sent.last_sent_at)}
                    </Text>
                    <Text style={styles.sentBody}>
                      {sent.guards_notified} {sent.guards_notified === 1 ? "guard was" : "guards were"}{" "}
                      notified
                      {sent.pending > 0 ? ` · ${sent.pending} still deciding` : ""}
                      {expiry ? ` · ${expiry}` : ""}. You&apos;ll get a notification the moment somebody
                      claims it.
                    </Text>
                    <TouchableOpacity
                      style={styles.resendBtn}
                      onPress={() => activeGap && broadcast(activeGap)}
                      activeOpacity={0.8}
                      disabled={broadcasting}
                    >
                      {broadcasting ? (
                        <ActivityIndicator size="small" color={colors.textMuted} />
                      ) : (
                        <Text style={styles.resendText}>Send again</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              }

              return (
                <TouchableOpacity
                  style={styles.broadcastBtn}
                  onPress={() => activeGap && broadcast(activeGap)}
                  activeOpacity={0.85}
                  disabled={broadcasting}
                >
                  {broadcasting ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <>
                      <Text style={styles.broadcastText}>Broadcast to nearby guards</Text>
                      <Text style={styles.broadcastHint}>Last resort — anyone verified nearby can claim it</Text>
                    </>
                  )}
                </TouchableOpacity>
              );
            })()}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  back: { paddingVertical: spacing.sm },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },

  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  emptyTitle: { ...typography.titleCard, color: colors.text, marginBottom: 4 },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },

  gapCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  gapCardCritical: { borderColor: colors.error },
  urgencyPill: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
    marginBottom: spacing.sm,
  },
  urgencyText: { ...typography.captionMuted, fontWeight: "700" },
  gapEvent: { ...typography.titleCard, color: colors.text },
  gapSite: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  gapMeta: { ...typography.caption, color: colors.textMuted, marginTop: 6 },
  gapBroadcast: { ...typography.captionMuted, color: colors.successLight, marginTop: 6 },
  gapCta: { ...typography.caption, color: colors.accent, fontWeight: "700", marginTop: spacing.sm },

  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sheetHeader: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginBottom: spacing.md },
  sheetTitle: { ...typography.title, color: colors.text },
  sheetSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  sheetClose: { paddingHorizontal: spacing.sm, paddingVertical: 4 },
  sheetCloseText: { ...typography.label, color: colors.accent },
  sheetEmpty: { ...typography.bodySmall, color: colors.textMuted, paddingVertical: spacing.lg },

  candidateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  candidateNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  candidateName: { ...typography.body, color: colors.text, flexShrink: 1 },
  candidateMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.full },
  tagText: { fontSize: 10, fontWeight: "800" },

  callBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  callBtnText: { ...typography.caption, color: colors.text, fontWeight: "700" },
  assignBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    minWidth: 74,
    alignItems: "center",
  },
  assignBtnMuted: { backgroundColor: colors.accentDark },
  assignBtnText: { ...typography.caption, color: "#04140f", fontWeight: "800" },

  broadcastBtn: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderActive,
    alignItems: "center",
  },
  broadcastText: { ...typography.body, color: colors.accent, fontWeight: "700" },
  broadcastHint: { ...typography.captionMuted, color: colors.textMuted, marginTop: 2 },

  sentPanel: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.success,
    backgroundColor: colors.successSoft,
  },
  sentTitle: { ...typography.body, color: colors.successLight, fontWeight: "700" },
  sentBody: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  resendBtn: {
    marginTop: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  resendText: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
});
