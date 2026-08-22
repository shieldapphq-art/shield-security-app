/**
 * Global "you're in a voice room" bar for mobile. Because group rooms don't take
 * over the screen (unlike a 1:1 call), this slim bar keeps mute/leave reachable
 * from anywhere and taps back into Mission Control. Renders nothing when not in
 * a room.
 */

import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useCall } from "../../contexts/CallContext";
import { colors, spacing, radius, typography } from "../../theme";

export function GroupRoomBar() {
  const { groupSession, isMuted, toggleMute, leaveGroupRoom, endGroupRoom } = useCall();
  const router = useRouter();

  if (!groupSession) return null;

  const isHost = groupSession.role === "host";
  const canSpeak = groupSession.role !== "listener";

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.bar}>
        <TouchableOpacity
          style={styles.label}
          onPress={() => router.push("/(tabs)/messages")}
        >
          <View style={styles.dot} />
          <Text style={styles.labelText}>In voice room</Text>
        </TouchableOpacity>

        {canSpeak && (
          <TouchableOpacity
            style={[styles.pill, isMuted && styles.pillDanger]}
            onPress={toggleMute}
          >
            <Text style={styles.pillText}>{isMuted ? "🔇" : "🎙️"}</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.pill, styles.leave]}
          onPress={() => (isHost ? endGroupRoom() : leaveGroupRoom())}
        >
          <Text style={styles.leaveText}>{isHost ? "End" : "Leave"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 92,
    alignItems: "center",
    zIndex: 50,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.success,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  label: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.live },
  labelText: { ...typography.caption, color: colors.successLight, fontWeight: "700" },
  pill: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  pillDanger: { backgroundColor: colors.errorSoft },
  pillText: { fontSize: 14 },
  leave: { backgroundColor: colors.error, paddingHorizontal: spacing.md },
  leaveText: { ...typography.caption, color: "#fff", fontWeight: "700" },
});
