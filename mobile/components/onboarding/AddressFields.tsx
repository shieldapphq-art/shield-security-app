/**
 * AddressFields — postcode-driven UK address capture shared across signup
 * wizards. Handles the "Find address" lookup, the resulting address list, and
 * the line1 / line2 / city / postcode inputs. Resolved lat/lng (when available)
 * is surfaced via onLatLng so callers can persist it for distance matching.
 */

import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import { lookupPostcode, type PostcodeAddress } from "../../lib/onboarding/postcode";

export type AddressValue = {
  addressLine1: string;
  addressLine2: string;
  city: string;
  postcode: string;
};

type Props = {
  value: AddressValue;
  onChange: (patch: Partial<AddressValue>) => void;
  onLatLng?: (lat: number, lng: number) => void;
  autoFocus?: boolean;
};

export function AddressFields({ value, onChange, onLatLng, autoFocus }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<PostcodeAddress[]>([]);

  const runLookup = async () => {
    setLoading(true);
    setError(null);
    setAddresses([]);
    const result = await lookupPostcode(value.postcode);
    if (result.ok) {
      setAddresses(result.addresses);
      const first = result.addresses[0];
      if (first?.latitude && first?.longitude) onLatLng?.(first.latitude, first.longitude);
    } else {
      setError(result.message);
    }
    setLoading(false);
  };

  const selectAddress = (addr: PostcodeAddress) => {
    onChange({
      addressLine1: addr.line_1 || "",
      addressLine2: addr.line_2 || "",
      city: addr.post_town || addr.town_or_city || "",
      postcode: addr.postcode || value.postcode,
    });
    if (addr.latitude && addr.longitude) onLatLng?.(addr.latitude, addr.longitude);
    setAddresses([]);
  };

  return (
    <View>
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Postcode *</Text>
        <View style={styles.postcodeRow}>
          <TextInput
            style={[styles.input, styles.postcodeInput]}
            value={value.postcode}
            onChangeText={(v) => onChange({ postcode: v })}
            placeholder="e.g. B1 1AA"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            autoFocus={autoFocus}
          />
          <TouchableOpacity
            style={[styles.lookupBtn, loading && styles.lookupBtnDisabled]}
            onPress={runLookup}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Text style={styles.lookupText}>Find address</Text>
            )}
          </TouchableOpacity>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>

      {addresses.length > 0 && (
        <View style={styles.addressList}>
          <Text style={styles.addressListTitle}>Select your address</Text>
          <ScrollView style={styles.addressScroll} nestedScrollEnabled>
            {addresses.map((addr, i) => (
              <TouchableOpacity key={i} style={styles.addressItem} onPress={() => selectAddress(addr)}>
                <Text style={styles.addressItemText}>
                  {[addr.line_1, addr.line_2, addr.post_town].filter(Boolean).join(", ")}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Address Line 1 *</Text>
        <TextInput
          style={styles.input}
          value={value.addressLine1}
          onChangeText={(v) => onChange({ addressLine1: v })}
          placeholder="Street address"
          placeholderTextColor={colors.textMuted}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Address Line 2</Text>
        <TextInput
          style={styles.input}
          value={value.addressLine2}
          onChangeText={(v) => onChange({ addressLine2: v })}
          placeholder="Building, floor, etc. (optional)"
          placeholderTextColor={colors.textMuted}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>City *</Text>
        <TextInput
          style={styles.input}
          value={value.city}
          onChangeText={(v) => onChange({ city: v })}
          placeholder="e.g. Birmingham"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="words"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  postcodeRow: { flexDirection: "row", gap: spacing.sm },
  postcodeInput: { flex: 1 },
  lookupBtn: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.accent,
  },
  lookupBtnDisabled: { opacity: 0.6 },
  lookupText: { ...typography.label, color: colors.accent, fontWeight: "600" },
  error: { ...typography.caption, color: colors.error, marginTop: spacing.xs },
  addressList: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    overflow: "hidden",
  },
  addressListTitle: { ...typography.label, color: colors.textSecondary, padding: spacing.md, paddingBottom: spacing.xs },
  addressScroll: { maxHeight: 200 },
  addressItem: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  addressItemText: { ...typography.bodySmall, color: colors.text },
});
