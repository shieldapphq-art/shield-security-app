/**
 * Instagram-style top toast when a Mission Control group chat gets a new message.
 * Tap → open the chat. Swipe up → dismiss. Auto-hides after a few seconds.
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
import { supabase } from "../../lib/supabase";
import { getFocusedMissionChat, requestOpenMissionChat } from "../../lib/missionChatFocus";
import { useAuthStore } from "../../stores";
import { useCall } from "../../contexts/CallContext";
import { colors, radius, spacing, typography } from "../../theme";
import { safeHaptic } from "../../lib/haptics";

type ToastPayload = {
  id: string;
  chatId: string;
  chatName: string;
  senderName: string;
  preview: string;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name[0] || "?").toUpperCase();
}

function previewForMessage(content: string, messageType: string): string {
  const trimmed = (content || "").trim().replace(/\s+/g, " ");
  if (messageType === "location") return "Shared a location";
  if (messageType === "image") return "Sent a photo";
  if (messageType === "checkin") return trimmed || "Status update";
  if (!trimmed) return "New message";
  return trimmed.length > 90 ? `${trimmed.slice(0, 87)}…` : trimmed;
}

export function MissionMessageToast() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const agencyId = useAuthStore((s) => s.agencyId);
  const { isIncomingCall, callState, groupSession } = useCall();

  const [toast, setToast] = useState<ToastPayload | null>(null);
  const toastRef = useRef<ToastPayload | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const clearHideTimer = () => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const hideToast = useCallback(
    (animate = true) => {
      clearHideTimer();
      toastRef.current = null;
      if (!animate) {
        setToast(null);
        translateY.setValue(-120);
        opacity.setValue(0);
        return;
      }
      Animated.parallel([
        Animated.timing(translateY, { toValue: -120, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start(() => setToast(null));
    },
    [opacity, translateY],
  );

  const showToast = useCallback(
    (next: ToastPayload) => {
      // Suppress while a 1:1 call UI owns the screen.
      if (isIncomingCall) return;
      if (callState !== "idle" && !groupSession) return;

      clearHideTimer();
      toastRef.current = next;
      setToast(next);
      safeHaptic("selection");
      translateY.setValue(-80);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8 }),
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      ]).start();

      hideTimerRef.current = setTimeout(() => hideToast(true), 4500);
    },
    [callState, groupSession, hideToast, isIncomingCall, opacity, translateY],
  );

  useEffect(() => {
    if (!supabase || !userId) return;
    const client = supabase;
    const uid = userId;

    const channel = client
      .channel(`mission_message_toast:${uid}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "group_chat_messages",
        },
        async (payload) => {
          const msg = payload.new as {
            id: string;
            group_chat_id: string;
            sender_id: string;
            content: string;
            message_type: string;
          };
          if (!msg?.group_chat_id) return;
          if (msg.sender_id === uid) return;
          if (getFocusedMissionChat() === msg.group_chat_id) return;

          // Confirm membership (RLS usually already limits rows, but be explicit).
          const { data: membership } = await client
            .from("group_chat_members")
            .select("group_chat_id")
            .eq("group_chat_id", msg.group_chat_id)
            .eq("user_id", uid)
            .maybeSingle();
          if (!membership) return;

          const [{ data: chat }, { data: sender }] = await Promise.all([
            client.from("group_chats").select("name").eq("id", msg.group_chat_id).maybeSingle(),
            client
              .from("group_chat_members")
              .select("display_name")
              .eq("group_chat_id", msg.group_chat_id)
              .eq("user_id", msg.sender_id)
              .maybeSingle(),
          ]);

          showToast({
            id: msg.id,
            chatId: msg.group_chat_id,
            chatName: chat?.name || "Mission Control",
            senderName:
              msg.message_type === "system"
                ? "Mission Control"
                : sender?.display_name || "Team member",
            preview: previewForMessage(msg.content, msg.message_type || "text"),
          });
        },
      )
      .subscribe();

    return () => {
      clearHideTimer();
      client.removeChannel(channel);
    };
  }, [userId, showToast]);

  // If the user opens this chat while the toast is up, tuck it away.
  useEffect(() => {
    if (!toast) return;
    const tick = setInterval(() => {
      if (getFocusedMissionChat() === toast.chatId) hideToast(true);
    }, 400);
    return () => clearInterval(tick);
  }, [toast, hideToast]);

  const openChat = useCallback(() => {
    if (!toast) return;
    const chatId = toast.chatId;
    hideToast(false);
    safeHaptic("selection");
    requestOpenMissionChat(chatId);
    if (agencyId) {
      router.push(`/agency/mission-control?chatId=${encodeURIComponent(chatId)}` as any);
    } else {
      router.push(`/(tabs)/messages?chatId=${encodeURIComponent(chatId)}` as any);
    }
  }, [agencyId, hideToast, router, toast]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy < 0) translateY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy < -28 || g.vy < -0.55) {
            hideToast(true);
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              friction: 8,
            }).start();
          }
        },
      }),
    [hideToast, translateY],
  );

  if (!toast) return null;

  return (
    <View style={[styles.wrap, { top: insets.top + 6 }]} pointerEvents="box-none">
      <Animated.View
        style={[styles.card, { opacity, transform: [{ translateY }] }]}
        {...panResponder.panHandlers}
      >
        <TouchableOpacity style={styles.hit} onPress={openChat} activeOpacity={0.92}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(toast.senderName)}</Text>
          </View>
          <View style={styles.copy}>
            <Text style={styles.chatName} numberOfLines={1}>
              {toast.chatName}
            </Text>
            <Text style={styles.senderLine} numberOfLines={1}>
              <Text style={styles.senderName}>{toast.senderName}</Text>
              <Text style={styles.senderSep}> · </Text>
              <Text style={styles.preview}>{toast.preview}</Text>
            </Text>
          </View>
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
    zIndex: 80,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    overflow: "hidden",
  },
  hit: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.glassBorderAccent ?? colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    ...typography.caption,
    color: colors.accent,
    fontWeight: "800",
  },
  copy: { flex: 1, minWidth: 0 },
  chatName: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: "600",
    marginBottom: 2,
  },
  senderLine: {
    ...typography.bodySmall,
    color: colors.text,
  },
  senderName: {
    fontWeight: "700",
    color: colors.text,
  },
  senderSep: {
    color: colors.textMuted,
  },
  preview: {
    fontWeight: "500",
    color: colors.text,
  },
});
