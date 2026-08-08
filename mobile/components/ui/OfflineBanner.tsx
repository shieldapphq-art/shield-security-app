import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius, spacing, typography } from "../../theme";
import { useConnectivityStore } from "../../stores/useConnectivityStore";

/**
 * Tells the user that what they can see may be out of date.
 *
 * Deliberately floats rather than pushing the layout down, and never blocks
 * the screen: an ops manager at a venue still needs the guard list and phone
 * numbers they loaded five minutes ago, and hiding those behind an error would
 * be worse than showing stale data with a warning.
 */
export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const online = useConnectivityStore((s) => s.online);
  if (online) return null;

  return (
    <View style={[styles.wrap, { bottom: insets.bottom + 76 }]} pointerEvents="none">
      <View style={styles.pill}>
        <Text style={styles.dot}>●</Text>
        <Text style={styles.text}>No connection — showing the last data loaded</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 50,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  dot: { color: colors.warning, fontSize: 9 },
  text: { ...typography.caption, color: colors.warning, fontWeight: "700" },
});
