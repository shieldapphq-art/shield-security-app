/**
 * Required photo ID step — passport or UK driving licence.
 */

import { useState } from "react";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import { safeHaptic } from "../../lib/haptics";
import type { IdDocKind, StagedIdDoc } from "../../lib/uploadIdentityDoc";

type Props = {
  value: StagedIdDoc | null;
  onChange: (doc: StagedIdDoc | null) => void;
};

export function OnboardingIdStep({ value, onChange }: Props) {
  const [kind, setKind] = useState<IdDocKind>(value?.kind ?? "passport");

  const pickFile = async (source: "files" | "camera" | "library") => {
    try {
      if (source === "files") {
        const result = await DocumentPicker.getDocumentAsync({
          type: ["application/pdf", "image/*"],
          copyToCacheDirectory: true,
        });
        if (result.canceled || !result.assets?.[0]) return;
        const asset = result.assets[0];
        onChange({
          uri: asset.uri,
          name: asset.name || `id.${asset.mimeType?.includes("pdf") ? "pdf" : "jpg"}`,
          mimeType: asset.mimeType || "application/octet-stream",
          kind,
        });
        safeHaptic("success");
        return;
      }

      const permission =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow camera / photos to upload your ID.");
        return;
      }
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.85,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.85,
            });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const name = asset.fileName || `id-${Date.now()}.jpg`;
      onChange({
        uri: asset.uri,
        name,
        mimeType: asset.mimeType || "image/jpeg",
        kind,
      });
      safeHaptic("success");
    } catch (e: any) {
      Alert.alert("Upload failed", e?.message || "Could not attach that file.");
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Photo ID</Text>
      <Text style={styles.subtitle}>
        Upload a passport or driving licence so we can verify who you are before activating
        your account.
      </Text>

      <View style={styles.kindRow}>
        {(
          [
            { id: "passport" as const, label: "Passport" },
            { id: "driving_license" as const, label: "Driving licence" },
          ] as const
        ).map((opt) => (
          <TouchableOpacity
            key={opt.id}
            style={[styles.kindChip, kind === opt.id && styles.kindChipActive]}
            onPress={() => {
              setKind(opt.id);
              if (value) onChange({ ...value, kind: opt.id });
            }}
          >
            <Text style={[styles.kindText, kind === opt.id && styles.kindTextActive]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {value ? (
        <View style={styles.fileCard}>
          <Text style={styles.fileName} numberOfLines={2}>
            {value.name}
          </Text>
          <Text style={styles.fileMeta}>
            {value.kind === "passport" ? "Passport" : "Driving licence"}
          </Text>
          <TouchableOpacity onPress={() => onChange(null)}>
            <Text style={styles.remove}>Remove</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.actions}>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => pickFile("library")}>
            <Text style={styles.primaryBtnText}>Choose photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => pickFile("camera")}>
            <Text style={styles.secondaryBtnText}>Take photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => pickFile("files")}>
            <Text style={styles.secondaryBtnText}>Upload PDF / file</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  title: { ...typography.title, color: colors.text },
  subtitle: { ...typography.body, color: colors.textSecondary, lineHeight: 22 },
  kindRow: { flexDirection: "row", gap: spacing.sm },
  kindChip: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    backgroundColor: colors.surface,
  },
  kindChipActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accent + "22",
  },
  kindText: { ...typography.label, color: colors.textSecondary },
  kindTextActive: { color: colors.accent },
  actions: { gap: spacing.sm },
  primaryBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  primaryBtnText: { ...typography.label, color: colors.text, fontWeight: "600" },
  secondaryBtn: {
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: { ...typography.label, color: colors.textSecondary },
  fileCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  fileName: { ...typography.body, color: colors.text },
  fileMeta: { ...typography.caption, color: colors.textMuted },
  remove: { ...typography.caption, color: colors.error, marginTop: spacing.sm },
});
