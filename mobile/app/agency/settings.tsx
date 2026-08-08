import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { AGENCY_HOME, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import { fetchAgencyProfile, updateAgencyProfile, type AgencyProfile } from "../../lib/agency";

export default function AgencySettings() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<AgencyProfile | null>(null);

  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");

  const load = useCallback(async () => {
    if (!agencyId) return;
    const p = await fetchAgencyProfile(agencyId);
    if (p) {
      setProfile(p);
      setName(p.name ?? "");
      setCity(p.city ?? "");
      setPhone(p.phone ?? "");
      setWebsite(p.website ?? "");
      setDescription(p.description ?? "");
    }
    setLoading(false);
  }, [agencyId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = useCallback(async () => {
    if (!agencyId) return;
    if (!name.trim()) {
      Alert.alert("Name required", "Your agency needs a name.");
      return;
    }
    setSaving(true);
    const { error } = await updateAgencyProfile(agencyId, {
      name: name.trim(),
      city: city.trim(),
      phone: phone.trim(),
      website: website.trim(),
      description: description.trim(),
    });
    setSaving(false);
    if (error) Alert.alert("Couldn't save", error);
    else Alert.alert("Saved", "Your agency profile has been updated.");
  }, [agencyId, name, city, phone, website, description]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity onPress={() => backOr(AGENCY_HOME)} style={styles.back}>
          <Text style={styles.link}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Agency settings</Text>

        {profile && (
          <View style={styles.statusRow}>
            <View style={[styles.pill, { backgroundColor: profile.is_verified ? colors.successSoft : colors.warningSoft }]}>
              <Text style={[styles.pillText, { color: profile.is_verified ? colors.success : colors.warning }]}>
                {profile.is_verified ? "Verified" : "Unverified"}
              </Text>
            </View>
            {profile.average_rating ? (
              <Text style={styles.metaText}>★ {profile.average_rating.toFixed(1)}</Text>
            ) : null}
            <Text style={styles.metaText}>{profile.total_staff ?? 0} staff</Text>
          </View>
        )}

        <Field label="Agency name">
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholderTextColor={colors.textMuted} />
        </Field>
        <Field label="City">
          <TextInput style={styles.input} value={city} onChangeText={setCity} placeholderTextColor={colors.textMuted} />
        </Field>
        <Field label="Phone">
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholderTextColor={colors.textMuted}
          />
        </Field>
        <Field label="Website">
          <TextInput
            style={styles.input}
            value={website}
            onChangeText={setWebsite}
            autoCapitalize="none"
            placeholder="https://…"
            placeholderTextColor={colors.textMuted}
          />
        </Field>
        <Field label="About">
          <TextInput
            style={[styles.input, styles.multiline]}
            value={description}
            onChangeText={setDescription}
            multiline
            placeholder="Tell venues and guards about your agency…"
            placeholderTextColor={colors.textMuted}
          />
        </Field>

        <TouchableOpacity style={[styles.save, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
          <Text style={styles.saveText}>{saving ? "Saving…" : "Save changes"}</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm, marginBottom: spacing.md },
  statusRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.lg },
  pill: { paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.full },
  pillText: { ...typography.captionMuted, fontWeight: "700" },
  metaText: { ...typography.caption, color: colors.textSecondary },
  field: { marginBottom: spacing.lg },
  label: { ...typography.label, color: colors.textSecondary, marginBottom: spacing.xs },
  input: {
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    color: colors.text,
    ...typography.body,
  },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  save: { backgroundColor: colors.accent, paddingVertical: 16, borderRadius: radius.md, alignItems: "center", marginTop: spacing.sm },
  saveText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
});
