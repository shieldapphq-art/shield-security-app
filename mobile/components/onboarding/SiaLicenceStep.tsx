/**
 * SiaLicenceStep — collects the 16-digit SIA licence number + expiry during
 * signup. The live check runs at submit (POST /api/verify/self) once the guard
 * is authenticated; this step only captures and formats the input.
 */

import { StyleSheet, Text, TextInput, View } from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import { formatExpiryDate, formatSIANumber } from "../../lib/onboarding/sia";

type Props = {
  siaNumber: string;
  siaExpiry: string;
  onChangeNumber: (v: string) => void;
  onChangeExpiry: (v: string) => void;
  error?: string | null;
};

export function SiaLicenceStep({
  siaNumber,
  siaExpiry,
  onChangeNumber,
  onChangeExpiry,
  error,
}: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>SIA licence</Text>
      <Text style={styles.subtitle}>
        Enter your 16-digit SIA licence number. We check it live against the official SIA register
        and match it to your name.
      </Text>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Licence Number *</Text>
        <TextInput
          style={styles.input}
          value={siaNumber}
          onChangeText={(t) => onChangeNumber(formatSIANumber(t))}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          maxLength={19}
          autoFocus
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Expiry Date *</Text>
        <TextInput
          style={styles.input}
          value={siaExpiry}
          onChangeText={(t) => onChangeExpiry(formatExpiryDate(t))}
          placeholder="DD/MM/YYYY"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          maxLength={10}
        />
      </View>

      {error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Your name on Shield must match your SIA licence exactly, or verification will fail.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: spacing.md },
  title: { ...typography.display, fontSize: 24, color: colors.text },
  subtitle: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
    lineHeight: 20,
  },
  fieldGroup: { marginBottom: spacing.lg },
  label: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.xs, fontWeight: "500" },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 16,
    ...typography.body,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  infoBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  infoText: { ...typography.bodySmall, color: colors.textMuted, lineHeight: 20 },
  errorCard: {
    backgroundColor: colors.errorSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.error,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  errorIcon: { fontSize: 18 },
  errorText: { ...typography.bodySmall, color: colors.errorLight, flex: 1 },
});
