/**
 * Soft invite when someone starts a Mission Control voice room.
 * Floats above the tab bar on every screen — Join, open the chat, dismiss, or swipe up.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCall } from "../../contexts/CallContext";
import { supabase } from "../../lib/supabase";
import {
  getLiveVoiceInvites,
  subscribeToLiveSessions,
} from "../../lib/groupCalls";
import { requestOpenMissionChat } from "../../lib/missionChatFocus";
import { useAuthStore } from "../../stores";
import { colors, radius, spacing, typography } from "../../theme";
import { safeHaptic } from "../../lib/haptics";

type Invite = {
  sessionId: string;
  chatId: string;
  chatName: string;
  startedAt: string;
  startedBy: string;
};

export function VoiceRoomInviteBanner() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { groupSession, joinGroupRoom, callState, isIncomingCall } = useCall();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const agencyId = useAuthStore((s) => s.agencyId);

  const [invites, setInvites] = useState<Invite[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [joining, setJoining] = useState(false);

  const translateY = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const refresh = useCallback(async () => {
    if (!supabase || !userId) {
      setInvites([]);
      return;
    }
    const rows = await getLiveVoiceInvites(supabase, userId);
    setInvites(rows);
  }, [userId]);

  useEffect(() => {
    if (!supabase || !userId) return;
    const client = supabase;
    void refresh();
    const unsub = subscribeToLiveSessions(client, () => void refresh(), "voice_room_invite_banner");
    // Realtime can miss a beat on backgrounded phones — light poll as backup.
    const poll = setInterval(() => void refresh(), 12_000);
    return () => {
      unsub();
      clearInterval(poll);
    };
  }, [userId, refresh]);

  // Drop dismissals for rooms that have ended so a future room can invite again.
  useEffect(() => {
    const live = new Set(invites.map((i) => i.sessionId));
    setDismissedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (live.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [invites]);

  const activeInvite = useMemo(() => {
    if (!userId) return null;
    if (groupSession) return null; // already in a room — GroupRoomBar owns the chrome
    if (isIncomingCall) return null;
    if (callState !== "idle") return null;
    return (
      invites.find((i) => !dismissedIds.has(i.sessionId) && i.startedBy !== userId) ?? null
    );
  }, [invites, dismissedIds, groupSession, userId, isIncomingCall, callState]);

  useEffect(() => {
    if (!activeInvite) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: 24, duration: 160, useNativeDriver: true }),
      ]).start();
      return;
    }
    translateY.setValue(28);
    opacity.setValue(0);
    safeHaptic("success");
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8 }),
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [activeInvite?.sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const dismiss = useCallback(() => {
    if (!activeInvite) return;
    setDismissedIds((prev) => new Set(prev).add(activeInvite.sessionId));
    safeHaptic("selection");
  }, [activeInvite]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy < 0) translateY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy < -36 || g.vy < -0.6) {
            Animated.timing(translateY, {
              toValue: -120,
              duration: 160,
              useNativeDriver: true,
            }).start(() => dismiss());
          } else {
            Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
          }
        },
      }),
    [dismiss, translateY],
  );

  const openChat = useCallback(() => {
    if (!activeInvite) return;
    const chatId = activeInvite.chatId;
    safeHaptic("selection");
    // Set pending BEFORE navigate so Messages can open the thread even when
    // the tab is already focused and query params don't re-fire.
    requestOpenMissionChat(chatId);
    if (agencyId) {
      router.push(`/agency/mission-control?chatId=${encodeURIComponent(chatId)}` as any);
    } else {
      router.push(`/(tabs)/messages?chatId=${encodeURIComponent(chatId)}` as any);
    }
  }, [activeInvite, agencyId, router]);

  const handleJoin = useCallback(async () => {
    if (!activeInvite || joining) return;
    setJoining(true);
    safeHaptic("selection");
    const chatId = activeInvite.chatId;
    const sessionId = activeInvite.sessionId;
    // Open the group chat first so Join feels instantaneous, then connect audio.
    requestOpenMissionChat(chatId);
    if (agencyId) {
      router.push(`/agency/mission-control?chatId=${encodeURIComponent(chatId)}` as any);
    } else {
      router.push(`/(tabs)/messages?chatId=${encodeURIComponent(chatId)}` as any);
    }
    try {
      await joinGroupRoom(sessionId, chatId);
    } finally {
      setJoining(false);
    }
  }, [activeInvite, agencyId, joining, joinGroupRoom, router]);

  if (!activeInvite) return null;

  const bottom = Math.max(insets.bottom, 8) + 78;

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <Animated.View
        style={[styles.card, { opacity, transform: [{ translateY }] }]}
        {...panResponder.panHandlers}
      >
        <TouchableOpacity style={styles.body} onPress={openChat} activeOpacity={0.9}>
          <View style={styles.dot} />
          <View style={styles.copy}>
            <Text style={styles.title}>Voice room started</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {activeInvite.chatName}
            </Text>
            <Text style={styles.hint}>Tap to open chat · swipe up to dismiss</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.joinBtn}
          onPress={handleJoin}
          disabled={joining}
          activeOpacity={0.85}
        >
          <Text style={styles.joinText}>{joining ? "…" : "Join"}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.dismissBtn}
          onPress={dismiss}
          hitSlop={10}
          accessibilityLabel="Dismiss"
        >
          <Text style={styles.dismissText}>✕</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    zIndex: 60,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.success,
    borderRadius: radius.lg,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minWidth: 0,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.live ?? colors.success,
  },
  copy: { flex: 1, minWidth: 0 },
  title: {
    ...typography.caption,
    color: colors.successLight ?? colors.success,
    fontWeight: "800",
  },
  subtitle: {
    ...typography.bodySmall,
    color: colors.text,
    fontWeight: "600",
    marginTop: 1,
  },
  hint: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
  },
  joinBtn: {
    backgroundColor: colors.success,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  joinText: {
    ...typography.caption,
    color: "#0a0a0a",
    fontWeight: "800",
  },
  dismissBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceElevated,
  },
  dismissText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
  },
});
