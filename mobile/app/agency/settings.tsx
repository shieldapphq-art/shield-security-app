import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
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
  const [postcode, setPostcode] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [commission, setCommission] = useState("");
  const [isRural, setIsRural] = useState(false);
  const [isCritical, setIsCritical] = useState(false);

  const load = useCallback(async () => {
    if (!agencyId) return;
    const p = await fetchAgencyProfile(agencyId);
    if (p) {
      setProfile(p);
      setName(p.name ?? "");
      setCity(p.city ?? "");
      setPostcode(p.postcode ?? "");
      setPhone(p.phone ?? "");
      setWebsite(p.website ?? "");
      setDescription(p.description ?? "");
      setCommission(p.default_commission_rate != null ? String(p.default_commission_rate) : "");
      setIsRural(p.is_rural === true);
      setIsCritical(p.is_critical === true);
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
      city: city.trim() || null,
      postcode: postcode.trim() || null,
      phone: phone.trim() || null,
      website: website.trim() || null,
      description: description.trim() || null,
      default_commission_rate: commission.trim() ? parseFloat(commission) : null,
      is_rural: isRural,
      is_critical: isCritical,
    });
    setSaving(false);
    if (error) Alert.alert("Couldn't save", error);
    else Alert.alert("Saved", "Your agency profile has been updated.");
  }, [agencyId, name, city, postcode, phone, website, description, commission, isRural, isCritical]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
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
          {profile.average_rating ? <Text style={styles.metaText}>★ {profile.average_rating.toFixed(1)}</Text> : null}
          <Text style={styles.metaText}>{profile.total_staff ?? 0} staff</Text>
        </View>
      )}

      <Text style={styles.section}>Profile</Text>
      <Field label="Agency name">
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholderTextColor={colors.textMuted} />
      </Field>
      <Field label="City">
        <TextInput style={styles.input} value={city} onChangeText={setCity} placeholderTextColor={colors.textMuted} />
      </Field>
      <Field label="Postcode">
        <TextInput style={styles.input} value={postcode} onChangeText={setPostcode} autoCapitalize="characters" placeholderTextColor={colors.textMuted} />
      </Field>
      <Field label="Phone">
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholderTextColor={colors.textMuted} />
      </Field>
      <Field label="Website">
        <TextInput style={styles.input} value={website} onChangeText={setWebsite} autoCapitalize="none" placeholder="https://…" placeholderTextColor={colors.textMuted} />
      </Field>
      <Field label="Default commission (%)">
        <TextInput style={styles.input} value={commission} onChangeText={setCommission} keyboardType="decimal-pad" placeholderTextColor={colors.textMuted} />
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

      <Text style={styles.section}>Cover sourcing</Text>
      <Text style={styles.sectionSub}>These preferences help Shield find cover when you post urgent gaps.</Text>
      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.toggleLabel}>Rural / remote sites</Text>
          <Text style={styles.toggleSub}>Wider search radius for hard-to-reach locations</Text>
        </View>
        <Switch value={isRural} onValueChange={setIsRural} trackColor={{ true: colors.accent }} />
      </View>
      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.toggleLabel}>Critical events</Text>
          <Text style={styles.toggleSub}>Prioritise faster cover for high-stakes bookings</Text>
        </View>
        <Switch value={isCritical} onValueChange={setIsCritical} trackColor={{ true: colors.accent }} />
      </View>

      <TouchableOpacity style={styles.linkRow} onPress={() => router.push("/agency/saved-sites")}>
        <Text style={styles.linkRowLabel}>📍 Saved places</Text>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.linkRow} onPress={() => router.push("/insurance")}>
        <Text style={styles.linkRowLabel}>🛡️ Insurance verification</Text>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.linkRow} onPress={() => router.push("/agency/billing")}>
        <Text style={styles.linkRowLabel}>💷 Quotes & invoices</Text>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      <TouchableOpacity style={[styles.save, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
        <Text style={styles.saveText}>{saving ? "Saving…" : "Save changes"}</Text>
      </TouchableOpacity>
    </ScrollView>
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
  section: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1, marginTop: spacing.lg, marginBottom: spacing.sm },
  sectionSub: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.md },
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
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  toggleLabel: { ...typography.body, color: colors.text, fontWeight: "600" },
  toggleSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  linkRowLabel: { ...typography.body, color: colors.text, flex: 1 },
  chevron: { ...typography.title, color: colors.textMuted },
  save: { backgroundColor: colors.accent, paddingVertical: 16, borderRadius: radius.md, alignItems: "center" },
  saveText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
});
