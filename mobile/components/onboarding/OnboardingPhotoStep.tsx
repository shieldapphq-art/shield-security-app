/**
 * OnboardingPhotoStep — required profile/business photo during signup.
 *
 * The auth user doesn't exist yet while the wizard runs, so this only *stages*
 * a local image (uri + mimeType). The parent uploads it via `uploadProfileAvatar`
 * immediately after `supabase.auth.signUp` succeeds.
 */

import { useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { colors, typography, spacing, radius } from "../../theme";
import { safeHaptic } from "../../lib/haptics";

export type StagedPhoto = { uri: string; mimeType: string };

type Variant = "guard" | "venue" | "agency";

const COPY: Record<Variant, { title: string; subtitle: string; cta: string }> = {
  guard: {
    title: "Add your photo",
    subtitle:
      "This is how venues and teams recognise you on rosters, shift cards and Mission Control.",
    cta: "Add your photo",
  },
  venue: {
    title: "Add a venue photo",
    subtitle: "Help agencies and guards recognise your venue at a glance.",
    cta: "Add venue photo",
  },
  agency: {
    title: "Add your logo",
    subtitle: "Your logo appears on jobs, invites and messages to guards and venues.",
    cta: "Add agency logo",
  },
};

type Props = {
  variant: Variant;
  displayName: string;
  value: StagedPhoto | null;
  onChange: (photo: StagedPhoto | null) => void;
};

export function OnboardingPhotoStep({ variant, displayName, value, onChange }: Props) {
  const [working, setWorking] = useState(false);
  const copy = COPY[variant];

  const initials = (displayName || "?")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const pick = async (source: "camera" | "library") => {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== "granted") {
      Alert.alert(
        "Permission needed",
        source === "camera"
          ? "Allow camera access to take a photo."
          : "Allow photo library access to choose a photo.",
      );
      return;
    }

    setWorking(true);
    try {
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.85,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.85,
            });

      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      onChange({ uri: asset.uri, mimeType: asset.mimeType || "image/jpeg" });
      safeHaptic("success");
    } finally {
      setWorking(false);
    }
  };

  const openPicker = () => {
    Alert.alert(copy.title, "Choose how to add your photo", [
      { text: "Take photo", onPress: () => void pick("camera") },
      { text: "Choose from library", onPress: () => void pick("library") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{copy.title}</Text>
      <Text style={styles.subtitle}>{copy.subtitle}</Text>

      <TouchableOpacity
        style={styles.avatarBtn}
        onPress={openPicker}
        disabled={working}
        activeOpacity={0.85}
      >
        {value ? (
          <Image source={{ uri: value.uri }} style={styles.avatarImage} contentFit="cover" />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarInitials}>{initials}</Text>
          </View>
        )}
        <View style={styles.badge}>
          {working ? (
            <ActivityIndicator size="small" color="#000" />
          ) : (
            <Text style={styles.badgeText}>📷</Text>
          )}
        </View>
      </TouchableOpacity>

      <TouchableOpacity onPress={openPicker} disabled={working} activeOpacity={0.85}>
        <Text style={styles.action}>{value ? "Change photo" : copy.cta}</Text>
      </TouchableOpacity>

      {!value && <Text style={styles.hint}>A photo is required to continue.</Text>}
    </View>
  );
}

const AVATAR_SIZE = 148;

const styles = StyleSheet.create({
  wrap: { alignItems: "center", paddingTop: spacing.md },
  title: { ...typography.display, fontSize: 24, color: colors.text, textAlign: "center" },
  subtitle: {
    ...typography.bodySmall,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.xs,
    marginBottom: spacing.xxl,
    paddingHorizontal: spacing.md,
    lineHeight: 20,
  },
  avatarBtn: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    marginBottom: spacing.lg,
  },
  avatarImage: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  avatarFallback: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: "rgba(0,212,170,0.15)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,212,170,0.35)",
  },
  avatarInitials: { color: colors.accent, fontSize: 44, fontWeight: "700" },
  badge: {
    position: "absolute",
    right: 6,
    bottom: 6,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.background,
  },
  badgeText: { fontSize: 18 },
  action: { ...typography.body, color: colors.accent, fontWeight: "600" },
  hint: { ...typography.caption, color: colors.textMuted, marginTop: spacing.md },
});
