/**
 * GlowingButton — flat primary/secondary button (legacy name kept for imports).
 */

import React from "react";
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  ActivityIndicator,
} from "react-native";
import * as Haptics from "expo-haptics";
import { colors, typography, radius, spacing } from "../../theme";

interface GlowingButtonProps {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "success" | "warning" | "ghost";
  size?: "sm" | "md" | "lg";
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  pulse?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export function GlowingButton({
  title,
  onPress,
  variant = "primary",
  size = "md",
  icon,
  disabled = false,
  loading = false,
  style,
  textStyle,
}: GlowingButtonProps) {
  const handlePress = () => {
    if (disabled || loading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onPress();
  };

  const bg =
    variant === "primary"
      ? colors.accent
      : variant === "success"
        ? colors.success
        : variant === "warning"
          ? colors.warning
          : variant === "secondary"
            ? colors.surfaceElevated
            : "transparent";

  const borderColor =
    variant === "ghost" || variant === "secondary" ? colors.border : bg;

  const textColor =
    variant === "ghost"
      ? colors.text
      : variant === "secondary"
        ? colors.text
        : colors.textInverse;

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={handlePress}
      disabled={disabled || loading}
      style={[
        styles.button,
        styles[`size_${size}`],
        { backgroundColor: bg, borderColor },
        variant === "ghost" && styles.ghost,
        disabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <Text style={[styles.text, { color: textColor, fontSize: sizeFont[size] }, textStyle]}>
          {icon ? `${icon} ${title}` : title}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const sizeFont = { sm: 13, md: 15, lg: 17 };

const styles = StyleSheet.create({
  button: {
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  ghost: {
    backgroundColor: "transparent",
  },
  size_sm: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  size_md: {
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xl,
  },
  size_lg: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xxl,
  },
  text: {
    ...typography.label,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.5,
  },
});

export default GlowingButton;
