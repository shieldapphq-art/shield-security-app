/**
 * Avatar — a person's photo, falling back to their initials.
 *
 * Read-only. `ProfileAvatarPicker` is the editable version, and only ever
 * shows the signed-in user; use this one everywhere you render somebody else.
 */

import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { colors } from "../../theme";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZES: Record<AvatarSize, number> = {
  xs: 28,
  sm: 36,
  md: 44,
  lg: 64,
  xl: 96,
};

export function initialsFor(name: string | null | undefined): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

type Props = {
  name: string | null | undefined;
  avatarUrl?: string | null;
  /** A named size, or an exact pixel diameter to match an existing layout. */
  size?: AvatarSize | number;
  style?: StyleProp<ViewStyle>;
};

export function Avatar({ name, avatarUrl, size = "md", style }: Props) {
  const dimension = typeof size === "number" ? size : SIZES[size];
  const shape = {
    width: dimension,
    height: dimension,
    borderRadius: dimension / 2,
  };

  return (
    <View style={[avatarUrl ? styles.photo : styles.fallback, shape, style]}>
      {avatarUrl ? (
        <Image
          source={{ uri: avatarUrl }}
          style={shape}
          contentFit="cover"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={[styles.initials, { fontSize: Math.round(dimension * 0.38) }]}>
          {initialsFor(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: {
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  fallback: {
    backgroundColor: "rgba(0,212,170,0.15)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,212,170,0.35)",
  },
  initials: {
    color: colors.accent,
    fontWeight: "700",
  },
});
