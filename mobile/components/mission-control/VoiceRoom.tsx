/**
 * Clubhouse-style voice room panel for the mobile Mission Control screen.
 *
 * Mirrors the web VoiceRoom: the chat owner starts and hosts; everyone else
 * joins as a listener and raises a hand to speak. Media + Agora role live in
 * CallContext; this panel reflects the shared room state and drives the control
 * RPCs. Audio only actually plays on a dev/EAS build (Expo Go simulates it).
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Image } from "expo-image";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../lib/supabase";
import { colors, spacing, radius, typography } from "../../theme";
import { useCall } from "../../contexts/CallContext";
import { generateAgoraUid } from "../../lib/agora";
import { getApiBaseUrl } from "../../lib/api";
import {
  demoteToListener,
  endGroupCall,
  getActiveParticipants,
  getLiveSession,
  leaveGroupCall,
  lowerHand,
  promoteToSpeaker,
  raiseHand,
  setParticipantMuted,
  subscribeToVoiceRoom,
  type GroupCallParticipant,
  type GroupCallSession,
} from "../../lib/groupCalls";

interface VoiceRoomMember {
  user_id: string;
  display_name: string | null;
  role: string;
  avatar_url?: string | null;
}

interface Props {
  chatId: string;
  userId: string | null;
  isOwner: boolean;
  members: VoiceRoomMember[];
}

export function VoiceRoom({ chatId, userId, isOwner, members }: Props) {
  const {
    groupSession,
    groupSpeakingUids,
    startGroupRoom,
    joinGroupRoom,
    reconcileGroupRole,
    leaveGroupRoom,
    endGroupRoom,
    toggleMute,
    isMuted,
    callState,
  } = useCall();

  const [session, setSession] = useState<GroupCallSession | null>(null);
  const [participants, setParticipants] = useState<GroupCallParticipant[]>([]);
  const [busy, setBusy] = useState(false);
  const [showTip, setShowTip] = useState(false);

  const joinedHere = groupSession?.chatId === chatId;
  const myRoleRef = useRef<string | null>(null);

  const nameFor = useCallback(
    (uid: string) => members.find((m) => m.user_id === uid)?.display_name || "Team member",
    [members],
  );
  const avatarFor = useCallback(
    (uid: string) => members.find((m) => m.user_id === uid)?.avatar_url || null,
    [members],
  );

  // First-run explainer for listeners (guards). Shows once, then reachable via
  // the "?" in the header.
  const TIP_KEY = "vr_tip_seen_v1";
  useEffect(() => {
    const mine = participants.find((p) => p.user_id === userId);
    if (joinedHere && mine?.role === "listener") {
      void AsyncStorage.getItem(TIP_KEY).then((v) => setShowTip(v !== "1"));
    }
  }, [joinedHere, userId, participants]);

  const dismissTip = () => {
    setShowTip(false);
    void AsyncStorage.setItem(TIP_KEY, "1");
  };

  // Best-effort push to the rest of the team (mostly guards on mobile).
  const notifyServer = useCallback(
    async (body: { chatId: string; kind: "room_started" | "promoted"; targetUserId?: string }) => {
      if (!supabase) return;
      try {
        const accessToken = (await supabase.auth.getSession()).data.session?.access_token;
        await fetch(`${getApiBaseUrl()}/api/mission-control/voice-notify`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify(body),
        });
      } catch {
        // ignore
      }
    },
    [],
  );

  const handlePromote = useCallback(
    async (targetUserId: string) => {
      if (!session || !supabase) return;
      await promoteToSpeaker(supabase, session.id, targetUserId);
      void notifyServer({ chatId, kind: "promoted", targetUserId });
    },
    [session, chatId, notifyServer],
  );

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const live = await getLiveSession(supabase, chatId);
    setSession(live);
    if (!live) {
      setParticipants([]);
      return;
    }
    const rows = await getActiveParticipants(supabase, live.id);
    setParticipants(rows);

    // If the host changed our role while we're in the room, match Agora to it.
    if (joinedHere && userId) {
      const mine = rows.find((p) => p.user_id === userId);
      if (mine && mine.role !== myRoleRef.current) {
        myRoleRef.current = mine.role;
        await reconcileGroupRole(mine.role);
      }
    }
  }, [chatId, joinedHere, userId, reconcileGroupRole]);

  useEffect(() => {
    void refresh();
    if (!supabase) return;
    const unsub = subscribeToVoiceRoom(supabase, chatId, () => void refresh());
    return () => unsub();
  }, [chatId, refresh]);

  const handleStart = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await startGroupRoom(chatId);
      void notifyServer({ chatId, kind: "room_started" });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (busy || !session) return;
    setBusy(true);
    try {
      await joinGroupRoom(session.id, chatId);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    await leaveGroupRoom();
    await refresh();
  };

  const handleEnd = async () => {
    await endGroupRoom();
    await refresh();
  };

  const handleToggleHand = async () => {
    if (!session || !supabase) return;
    const mine = participants.find((p) => p.user_id === userId);
    if (mine?.hand_raised_at) await lowerHand(supabase, session.id);
    else await raiseHand(supabase, session.id);
    await refresh();
  };

  const handleMute = () => {
    toggleMute();
    if (session && userId && supabase) void setParticipantMuted(supabase, session.id, userId, !isMuted);
  };

  const busyOrInOtherCall = busy || (callState !== "idle" && !joinedHere);

  // No live room.
  if (!session) {
    if (!isOwner) return null;
    return (
      <View style={styles.banner}>
        <Text style={styles.bannerText}>Start a voice room for the team</Text>
        <TouchableOpacity
          style={[styles.primaryBtn, busyOrInOtherCall && styles.disabled]}
          onPress={handleStart}
          disabled={busyOrInOtherCall}
        >
          <Text style={styles.primaryBtnText}>🎙️ {busy ? "Starting…" : "Start"}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Live room but not joined here.
  if (!joinedHere) {
    return (
      <View style={[styles.banner, styles.liveBanner]}>
        <View style={styles.row}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>Voice room live · {participants.length} in room</Text>
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, busyOrInOtherCall && styles.disabled]}
          onPress={handleJoin}
          disabled={busyOrInOtherCall}
        >
          <Text style={styles.primaryBtnText}>{busy ? "Joining…" : "Join"}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const speakers = participants.filter((p) => p.role === "host" || p.role === "speaker");
  const listeners = participants.filter((p) => p.role === "listener");
  const raisedHands = listeners
    .filter((p) => p.hand_raised_at)
    .sort((a, b) => (a.hand_raised_at! < b.hand_raised_at! ? -1 : 1));
  const myRole = participants.find((p) => p.user_id === userId)?.role ?? groupSession?.role ?? "listener";
  const myHandRaised = Boolean(participants.find((p) => p.user_id === userId)?.hand_raised_at);

  const initial = (uid: string) => (nameFor(uid) || "?").trim()[0]?.toUpperCase() ?? "?";

  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <View style={{ flex: 1 }}>
          <View style={styles.row}>
            <View style={styles.liveDot} />
            <Text style={styles.panelTitle}>Voice room</Text>
          </View>
          <Text style={styles.panelSubtitle}>
            {speakers.length} speaking · {listeners.length} listening
          </Text>
        </View>
        <View style={styles.row}>
          {myRole === "listener" && (
            <TouchableOpacity style={styles.infoBtn} onPress={() => setShowTip((v) => !v)}>
              <Text style={styles.infoBtnText}>?</Text>
            </TouchableOpacity>
          )}
          {isOwner ? (
            <TouchableOpacity style={[styles.pillBtn, styles.pillDanger]} onPress={handleEnd}>
              <Text style={styles.pillDangerText}>End room</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.pillBtn} onPress={handleLeave}>
              <Text style={styles.pillBtnText}>Leave</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {myRole === "listener" && showTip && (
        <View style={styles.tipCard}>
          <View style={styles.tipHeader}>
            <Text style={styles.tipTitle}>How the voice room works</Text>
            <TouchableOpacity style={styles.tipDismiss} onPress={dismissTip}>
              <Text style={styles.tipDismissText}>Got it</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.tipLine}>🎧 You&apos;ve joined as a listener — you can hear the host.</Text>
          <Text style={styles.tipLine}>✋ Tap “Raise hand to speak” to ask for the mic.</Text>
          <Text style={styles.tipLine}>🎙️ When the host brings you up, your mic turns on.</Text>
        </View>
      )}

      {isOwner && raisedHands.length > 0 && (
        <View style={styles.handQueue}>
          <Text style={styles.handQueueTitle}>✋ Wants to speak · {raisedHands.length}</Text>
          {raisedHands.map((p) => (
            <View key={p.user_id} style={styles.handRow}>
              <View style={styles.row}>
                <View style={styles.avatarSmall}>
                  {avatarFor(p.user_id) ? (
                    <Image source={{ uri: avatarFor(p.user_id)! }} style={styles.avatarSmallImg} contentFit="cover" />
                  ) : (
                    <Text style={styles.avatarTextSmall}>{initial(p.user_id)}</Text>
                  )}
                </View>
                <Text style={styles.handName}>{nameFor(p.user_id)}</Text>
              </View>
              <TouchableOpacity style={styles.bringUpBtn} onPress={() => handlePromote(p.user_id)}>
                <Text style={styles.bringUpText}>↑ Bring up</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* Speakers — the stage */}
      <Text style={styles.sectionLabel}>On stage · {speakers.length}</Text>
      <View style={styles.grid}>
        {speakers.map((p) => {
          const speaking = groupSpeakingUids.has(generateAgoraUid(p.user_id));
          const canDemote = isOwner && p.role === "speaker";
          return (
            <View key={p.user_id} style={styles.tile}>
              <View style={[styles.speakerAvatar, speaking && styles.avatarSpeaking]}>
                {avatarFor(p.user_id) ? (
                  <Image source={{ uri: avatarFor(p.user_id)! }} style={styles.speakerImg} contentFit="cover" />
                ) : (
                  <Text style={styles.speakerAvatarText}>{initial(p.user_id)}</Text>
                )}
                {p.is_muted && (
                  <View style={styles.muteBadge}>
                    <Text style={styles.badgeText}>🔇</Text>
                  </View>
                )}
              </View>
              <Text style={styles.tileName} numberOfLines={1}>
                {nameFor(p.user_id)}
              </Text>
              {p.role === "host" ? (
                <Text style={styles.hostTag}>Host</Text>
              ) : (
                <Text style={styles.speakerTag}>Speaker</Text>
              )}
              {canDemote && (
                <TouchableOpacity
                  onPress={() => session && supabase && demoteToListener(supabase, session.id, p.user_id)}
                >
                  <Text style={styles.tileAction}>Move down</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </View>

      {/* Listeners — the audience */}
      <Text style={styles.sectionLabel}>Listening · {listeners.length}</Text>
      {listeners.length === 0 ? (
        <Text style={styles.emptyText}>No listeners yet</Text>
      ) : (
        <View style={styles.grid}>
          {listeners.map((p) => (
            <View key={p.user_id} style={styles.tile}>
              <View style={styles.listenerAvatar}>
                {avatarFor(p.user_id) ? (
                  <Image source={{ uri: avatarFor(p.user_id)! }} style={styles.listenerImg} contentFit="cover" />
                ) : (
                  <Text style={styles.listenerAvatarText}>{initial(p.user_id)}</Text>
                )}
                {p.hand_raised_at && (
                  <View style={styles.handBadge}>
                    <Text style={styles.badgeText}>✋</Text>
                  </View>
                )}
              </View>
              <Text style={styles.tileName} numberOfLines={1}>
                {nameFor(p.user_id)}
              </Text>
              {isOwner && (
                <TouchableOpacity style={styles.makeSpeakerBtn} onPress={() => handlePromote(p.user_id)}>
                  <Text style={styles.makeSpeakerText}>Make speaker</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Footer control — raise hand (listener) or mute (speaker/host) */}
      {myRole === "listener" ? (
        <TouchableOpacity
          style={[styles.handBtn, myHandRaised && styles.handBtnActive]}
          onPress={handleToggleHand}
        >
          <Text style={styles.handBtnText}>
            {myHandRaised ? "✋ Hand raised — tap to lower" : "✋ Raise hand to speak"}
          </Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={[styles.footerMute, isMuted && styles.footerMuteActive]}
          onPress={handleMute}
        >
          <Text style={[styles.footerMuteText, isMuted && styles.footerMuteTextActive]}>
            {isMuted ? "🔇 Mic off — tap to unmute" : "🎙️ Mic live — tap to mute"}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.sm,
    marginVertical: spacing.sm,
  },
  liveBanner: { backgroundColor: colors.successSoft, borderColor: colors.success },
  bannerText: { ...typography.bodySmall, color: colors.textSecondary },
  liveText: { ...typography.bodySmall, color: colors.successLight, fontWeight: "600" },
  panel: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginHorizontal: spacing.sm,
    marginVertical: spacing.sm,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  panelTitle: { ...typography.titleCard, color: colors.text },
  panelSubtitle: { ...typography.captionMuted, color: colors.textMuted, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.live },
  primaryBtn: {
    backgroundColor: colors.success,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  primaryBtnText: { ...typography.label, color: "#02120e", fontWeight: "700" },
  pillBtn: {
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
  },
  pillBtnText: { ...typography.caption, color: colors.text, fontWeight: "700" },
  pillDanger: { backgroundColor: colors.errorSoft },
  pillDangerText: { ...typography.caption, color: colors.errorLight, fontWeight: "700" },
  infoBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  infoBtnText: { ...typography.caption, color: colors.text, fontWeight: "700" },
  tipCard: {
    backgroundColor: colors.successSoft,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  tipHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.xs },
  tipTitle: { ...typography.caption, color: colors.successLight, fontWeight: "700" },
  tipDismiss: { backgroundColor: colors.success, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.xs },
  tipDismissText: { fontSize: 11, color: "#02120e", fontWeight: "700" },
  tipLine: { ...typography.caption, color: colors.textSecondary, marginTop: 3, lineHeight: 17 },
  disabled: { opacity: 0.5 },
  handQueue: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  handQueueTitle: { ...typography.caption, color: colors.warningLight, fontWeight: "700", marginBottom: spacing.xs },
  handRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
  handName: { ...typography.bodySmall, color: colors.text },
  bringUpBtn: { backgroundColor: colors.success, paddingHorizontal: spacing.sm, paddingVertical: 5, borderRadius: radius.xs },
  bringUpText: { ...typography.captionMuted, color: "#02120e", fontWeight: "700" },
  sectionLabel: {
    ...typography.captionMuted,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },

  // Clubhouse grid of people
  grid: { flexDirection: "row", flexWrap: "wrap", marginBottom: spacing.xs },
  tile: { width: "25%", alignItems: "center", marginBottom: spacing.md, paddingHorizontal: 2 },
  speakerAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.secondaryDark,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  avatarSpeaking: { borderColor: colors.success },
  speakerAvatarText: { fontSize: 22, color: "#fff", fontWeight: "700" },
  speakerImg: { width: "100%", height: "100%", borderRadius: 29 },
  listenerImg: { width: "100%", height: "100%", borderRadius: 24 },
  avatarSmallImg: { width: "100%", height: "100%", borderRadius: 14 },
  listenerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceHover,
    alignItems: "center",
    justifyContent: "center",
  },
  listenerAvatarText: { fontSize: 17, color: colors.textSecondary, fontWeight: "700" },
  muteBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    backgroundColor: colors.surface,
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  handBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    backgroundColor: colors.warningSoft,
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10 },
  tileName: { ...typography.caption, color: colors.text, fontWeight: "600", marginTop: 5, maxWidth: 72, textAlign: "center" },
  hostTag: {
    fontSize: 9,
    color: colors.secondaryLight,
    backgroundColor: colors.secondarySoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
    overflow: "hidden",
    marginTop: 2,
  },
  speakerTag: { fontSize: 9, color: colors.textMuted, marginTop: 2 },
  tileAction: { ...typography.captionMuted, color: colors.textMuted, marginTop: 4, textDecorationLine: "underline" },
  makeSpeakerBtn: {
    marginTop: 5,
    backgroundColor: colors.successSoft,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  makeSpeakerText: { fontSize: 10, color: colors.successLight, fontWeight: "700" },
  avatarSmall: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceHover, alignItems: "center", justifyContent: "center" },
  avatarTextSmall: { fontSize: 12, color: colors.textSecondary, fontWeight: "700" },
  emptyText: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.sm },
  handBtn: { backgroundColor: colors.success, borderRadius: radius.sm, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.sm },
  handBtnActive: { backgroundColor: colors.warningSoft },
  handBtnText: { ...typography.label, color: "#02120e", fontWeight: "700" },
  footerMute: { backgroundColor: colors.surfaceElevated, borderRadius: radius.sm, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.sm },
  footerMuteActive: { backgroundColor: colors.errorSoft },
  footerMuteText: { ...typography.label, color: colors.text, fontWeight: "600" },
  footerMuteTextActive: { color: colors.errorLight },
});
