import { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import * as Device from "expo-device";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import { colors, typography, spacing, radius } from "../../theme";
import {
  PermissionsStep,
  permissionsReady,
  type PermissionsCapture,
} from "../../components/auth/PermissionsStep";
import { OnboardingPhotoStep, type StagedPhoto } from "../../components/onboarding/OnboardingPhotoStep";
import { OnboardingIdStep } from "../../components/onboarding/OnboardingIdStep";
import { AddressFields } from "../../components/onboarding/AddressFields";
import { uploadProfileAvatar } from "../../lib/uploadAvatar";
import {
  uploadIdentityDocument,
  type StagedIdDoc,
} from "../../lib/uploadIdentityDoc";
import { isMissingColumnError } from "../../lib/postgresErrors";
import { useAuthStore } from "../../stores";

const TOTAL_STEPS = 8;

const serviceOptions = [
  { value: "door_supervision", label: "Door Supervision" },
  { value: "event_security", label: "Event Security" },
  { value: "corporate_security", label: "Corporate Security" },
  { value: "retail_security", label: "Retail Security" },
  { value: "close_protection", label: "Close Protection" },
  { value: "cctv_monitoring", label: "CCTV Monitoring" },
  { value: "mobile_patrol", label: "Mobile Patrol" },
  { value: "manned_guarding", label: "Manned Guarding" },
];

const staffRanges = [
  { value: "10", label: "1-10" },
  { value: "25", label: "11-25" },
  { value: "50", label: "26-50" },
  { value: "100", label: "51-100" },
  { value: "200", label: "100+" },
];

export default function AgencySignUp() {
  const insets = useSafeAreaInsets();
  const [currentStep, setCurrentStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [permissionsCapture, setPermissionsCapture] = useState<PermissionsCapture | null>(null);
  const [photo, setPhoto] = useState<StagedPhoto | null>(null);
  const [idDoc, setIdDoc] = useState<StagedIdDoc | null>(null);
  const [existingOauthUser, setExistingOauthUser] = useState(false);
  const loadAuth = useAuthStore((s) => s.loadAuth);
  const setAgency = useAuthStore((s) => s.setAgency);

  const [formData, setFormData] = useState({
    businessName: "",
    companiesHouseNumber: "",
    staffCount: "",
    services: [] as string[],
    addressLine1: "",
    addressLine2: "",
    city: "",
    postcode: "",
    description: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    password: "",
    confirmPassword: "",
  });

  useEffect(() => {
    if (!supabase) return;
    const sb = supabase;
    (async () => {
      const { data } = await sb.auth.getUser();
      if (!data.user) return;
      setExistingOauthUser(true);
      const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
      const name =
        (typeof meta.display_name === "string" && meta.display_name) ||
        (typeof meta.full_name === "string" && meta.full_name) ||
        "";
      setFormData((prev) => ({
        ...prev,
        contactEmail: data.user!.email ?? prev.contactEmail,
        contactName: name || prev.contactName,
      }));
    })();
  }, []);

  const updateField = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const patchAddress = (patch: Partial<{ addressLine1: string; addressLine2: string; city: string; postcode: string }>) => {
    setFormData((prev) => ({ ...prev, ...patch }));
  };

  const toggleService = (service: string) => {
    setFormData((prev) => ({
      ...prev,
      services: prev.services.includes(service)
        ? prev.services.filter((s) => s !== service)
        : [...prev.services, service],
    }));
  };

  const validateStep = (step: number): boolean => {
    switch (step) {
      case 1:
        if (!formData.businessName.trim()) {
          Alert.alert("Required", "Please enter your agency name.");
          return false;
        }
        return true;
      case 2:
        if (formData.services.length === 0) {
          Alert.alert("Required", "Please select at least one service you offer.");
          return false;
        }
        return true;
      case 3:
        if (!formData.addressLine1.trim() || !formData.city.trim() || !formData.postcode.trim()) {
          Alert.alert("Required", "Please fill in the required address fields.");
          return false;
        }
        return true;
      case 4:
        if (!formData.contactName.trim() || !formData.contactEmail.trim()) {
          Alert.alert("Required", "Please enter your name and email.");
          return false;
        }
        if (!formData.contactEmail.includes("@")) {
          Alert.alert("Invalid Email", "Please enter a valid email address.");
          return false;
        }
        return true;
      case 5:
        if (!photo) {
          Alert.alert("Logo required", "Please add your agency logo to continue.");
          return false;
        }
        return true;
      case 6:
        if (!idDoc) {
          Alert.alert("Photo ID required", "Please upload a passport or driving licence.");
          return false;
        }
        return true;
      case 7:
        if (existingOauthUser) return true;
        if (!formData.password || !formData.confirmPassword) {
          Alert.alert("Required", "Please enter and confirm your password.");
          return false;
        }
        if (formData.password.length < 8) {
          Alert.alert("Password Too Short", "Password must be at least 8 characters.");
          return false;
        }
        if (formData.password !== formData.confirmPassword) {
          Alert.alert("Mismatch", "Passwords do not match.");
          return false;
        }
        return true;
      case 8:
        if (!permissionsReady(permissionsCapture, true, "whenInUse")) {
          Alert.alert(
            "Permissions required",
            "Please enable notifications and location to finish creating your account."
          );
          return false;
        }
        return true;
      default:
        return true;
    }
  };

  const handleNext = () => {
    if (validateStep(currentStep) && currentStep < TOTAL_STEPS) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1);
    else router.back();
  };

  const handleSubmit = async () => {
    if (!validateStep(6) || !validateStep(7) || !validateStep(8)) return;
    if (!supabase || !idDoc) return;
    const sb = supabase;

    setIsLoading(true);
    try {
      let userId: string;
      const { data: existing } = await sb.auth.getUser();
      if (existing.user) {
        userId = existing.user.id;
        await sb.auth.updateUser({
          data: { role: "agency", display_name: formData.contactName },
        });
      } else {
        const { data: authData, error: authError } = await sb.auth.signUp({
          email: formData.contactEmail,
          password: formData.password,
          options: { data: { role: "agency", display_name: formData.contactName } },
        });
        if (authError) throw authError;
        if (!authData.user) throw new Error("Failed to create account");
        userId = authData.user.id;
      }

      const { error: profileError } = await sb.from("profiles").upsert({
        id: userId,
        user_id: userId,
        role: "agency",
        display_name: formData.contactName,
        email: formData.contactEmail || existing.user?.email || "",
      });
      if (profileError) console.error("Profile upsert error:", profileError);

      const agencyBase = {
        user_id: userId,
        name: formData.businessName,
        registration_number: formData.companiesHouseNumber || null,
        address_line1: formData.addressLine1,
        address_line2: formData.addressLine2 || null,
        city: formData.city,
        postcode: formData.postcode,
        email: formData.contactEmail,
        phone: formData.contactPhone || null,
        description: formData.description || null,
        total_staff: formData.staffCount ? parseInt(formData.staffCount, 10) : null,
      };
      const agencyFull = {
        ...agencyBase,
        services: formData.services,
        notifications_granted_at: permissionsCapture?.notifications.grantedAt ?? null,
      };

      let { data: agencyRow, error: agencyError } = await sb
        .from("agencies")
        .insert(agencyFull)
        .select("id, name, user_id, review_status, review_notes")
        .single();
      if (agencyError && isMissingColumnError(agencyError)) {
        const retry = await sb
          .from("agencies")
          .insert(agencyBase)
          .select("id, name, user_id, review_status, review_notes")
          .single();
        agencyRow = retry.data;
        agencyError = retry.error;
      }
      // Without an agency row the account cannot reach the agency app at all.
      if (agencyError) throw agencyError;
      if (agencyRow?.id) {
        setAgency(agencyRow.id, {
          id: agencyRow.id,
          name: agencyRow.name ?? formData.businessName,
          user_id: agencyRow.user_id ?? userId,
          review_status: agencyRow.review_status ?? "pending",
          review_notes: agencyRow.review_notes ?? null,
        });
      }

      if (photo) {
        try {
          await uploadProfileAvatar(sb, {
            userId,
            profileId: userId,
            uri: photo.uri,
            mimeType: photo.mimeType,
          });
        } catch (e) {
          console.warn("[Signup] agency logo upload failed:", e);
        }
      }

      try {
        await uploadIdentityDocument(sb, userId, idDoc);
      } catch (e) {
        console.warn("[Signup] agency ID upload failed:", e);
        throw new Error(
          e instanceof Error ? e.message : "Could not upload your photo ID. Please try again.",
        );
      }

      const pushToken = permissionsCapture?.notifications.token;
      if (pushToken) {
        const { error: pushErr } = await sb.from("push_tokens").upsert(
          {
            user_id: userId,
            token: pushToken,
            platform: Platform.OS,
            device_name: Device.deviceName || "Unknown",
            is_active: true,
          },
          { onConflict: "user_id,token" }
        );
        if (pushErr) console.warn("[Signup] push_tokens upsert failed:", pushErr.message);
      }

      await loadAuth();
      router.replace("/(agency)/home");
    } catch (err: any) {
      Alert.alert("Error", err.message || "Something went wrong");
    } finally {
      setIsLoading(false);
    }
  };

  const renderProgressBar = () => (
    <View style={styles.progressContainer}>
      <View style={styles.progressBar}>
        {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((step) => (
          <View key={step} style={styles.progressStepContainer}>
            <View
              style={[
                styles.progressDot,
                step <= currentStep && styles.progressDotActive,
                step < currentStep && styles.progressDotCompleted,
              ]}
            >
              {step < currentStep ? (
                <Text style={styles.progressCheck}>✓</Text>
              ) : (
                <Text style={[styles.progressNumber, step <= currentStep && styles.progressNumberActive]}>
                  {step}
                </Text>
              )}
            </View>
            {step < TOTAL_STEPS && (
              <View style={[styles.progressLine, step < currentStep && styles.progressLineActive]} />
            )}
          </View>
        ))}
      </View>
      <Text style={styles.progressText}>Step {currentStep} of {TOTAL_STEPS}</Text>
    </View>
  );

  const renderStep1 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Business details</Text>
      <Text style={styles.stepDescription}>Tell us about your agency</Text>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Agency Name *</Text>
        <TextInput
          style={styles.input}
          value={formData.businessName}
          onChangeText={(v) => updateField("businessName", v)}
          placeholder="As registered on Companies House"
          placeholderTextColor={colors.textMuted}
          autoFocus
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Companies House Number</Text>
        <TextInput
          style={styles.input}
          value={formData.companiesHouseNumber}
          onChangeText={(v) => updateField("companiesHouseNumber", v)}
          placeholder="e.g. 12345678 (optional)"
          placeholderTextColor={colors.textMuted}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Number of Staff</Text>
        <View style={styles.chipRow}>
          {staffRanges.map((range) => (
            <TouchableOpacity
              key={range.value}
              style={[styles.chip, formData.staffCount === range.value && styles.chipActive]}
              onPress={() => updateField("staffCount", range.value)}
            >
              <Text style={[styles.chipText, formData.staffCount === range.value && styles.chipTextActive]}>
                {range.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </View>
  );

  const renderStep2 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Services offered</Text>
      <Text style={styles.stepDescription}>What security services do you provide?</Text>

      <View style={styles.servicesList}>
        {serviceOptions.map((service) => (
          <TouchableOpacity
            key={service.value}
            style={[styles.serviceItem, formData.services.includes(service.value) && styles.serviceItemActive]}
            onPress={() => toggleService(service.value)}
          >
            <View style={[styles.checkbox, formData.services.includes(service.value) && styles.checkboxActive]}>
              {formData.services.includes(service.value) && <Text style={styles.checkmark}>✓</Text>}
            </View>
            <Text style={[styles.serviceText, formData.services.includes(service.value) && styles.serviceTextActive]}>
              {service.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.hint}>Select all that apply</Text>
    </View>
  );

  const renderStep3 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Business address</Text>
      <Text style={styles.stepDescription}>Where is your agency based?</Text>

      <AddressFields
        value={{
          addressLine1: formData.addressLine1,
          addressLine2: formData.addressLine2,
          city: formData.city,
          postcode: formData.postcode,
        }}
        onChange={patchAddress}
        autoFocus
      />

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>About Your Agency</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={formData.description}
          onChangeText={(v) => updateField("description", v)}
          placeholder="Tell venues about your agency... (optional)"
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
      </View>
    </View>
  );

  const renderStep4 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Contact details</Text>
      <Text style={styles.stepDescription}>How can venues reach you?</Text>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Your Name *</Text>
        <TextInput
          style={styles.input}
          value={formData.contactName}
          onChangeText={(v) => updateField("contactName", v)}
          placeholder="Full name"
          placeholderTextColor={colors.textMuted}
          autoFocus
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Email Address *</Text>
        <TextInput
          style={styles.input}
          value={formData.contactEmail}
          onChangeText={(v) => updateField("contactEmail", v)}
          placeholder="you@agency.com"
          placeholderTextColor={colors.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Phone Number</Text>
        <TextInput
          style={styles.input}
          value={formData.contactPhone}
          onChangeText={(v) => updateField("contactPhone", v)}
          placeholder="e.g. 07123 456789 (optional)"
          placeholderTextColor={colors.textMuted}
          keyboardType="phone-pad"
        />
      </View>
    </View>
  );

  const renderStep5 = () => (
    <OnboardingPhotoStep
      variant="agency"
      displayName={formData.businessName}
      value={photo}
      onChange={setPhoto}
    />
  );

  const renderStep6 = () => <OnboardingIdStep value={idDoc} onChange={setIdDoc} />;

  const renderStep7 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Create password</Text>
      <Text style={styles.stepDescription}>Secure your account</Text>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Password *</Text>
        <TextInput
          style={styles.input}
          value={formData.password}
          onChangeText={(v) => updateField("password", v)}
          placeholder="Min 8 characters"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoFocus
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Confirm Password *</Text>
        <TextInput
          style={styles.input}
          value={formData.confirmPassword}
          onChangeText={(v) => updateField("confirmPassword", v)}
          placeholder="Repeat password"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
        />
      </View>

      <View style={styles.summaryBox}>
        <Text style={styles.summaryTitle}>Account Summary</Text>
        <Text style={styles.summaryItem}>🏛️ {formData.businessName}</Text>
        <Text style={styles.summaryItem}>
          📋 {formData.services.length} service{formData.services.length !== 1 ? "s" : ""} offered
        </Text>
        <Text style={styles.summaryItem}>📧 {formData.contactEmail}</Text>
      </View>
    </View>
  );

  const renderStep8 = () => (
    <PermissionsStep requireLocation locationMode="whenInUse" onChange={setPermissionsCapture} submitting={isLoading} />
  );

  const submitDisabled = isLoading || !permissionsReady(permissionsCapture, true, "whenInUse");

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.headerIcon}>
            <Text style={styles.headerIconText}>🏛️</Text>
          </View>
          <Text style={styles.headerTitle}>Register Agency</Text>
        </View>
        <View style={styles.backButton} />
      </View>

      {renderProgressBar()}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {currentStep === 1 && renderStep1()}
        {currentStep === 2 && renderStep2()}
        {currentStep === 3 && renderStep3()}
        {currentStep === 4 && renderStep4()}
        {currentStep === 5 && renderStep5()}
        {currentStep === 6 && renderStep6()}
        {currentStep === 7 && renderStep7()}
        {currentStep === 8 && renderStep8()}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
        {currentStep < TOTAL_STEPS ? (
          <TouchableOpacity style={styles.nextButton} onPress={handleNext}>
            <Text style={styles.nextButtonText}>Next</Text>
            <Text style={styles.nextButtonArrow}>→</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.submitButton, submitDisabled && styles.submitButtonDisabled]}
            onPress={handleSubmit}
            disabled={submitDisabled}
          >
            {isLoading ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <Text style={styles.submitButtonText}>Create Account</Text>
            )}
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    fontSize: 32,
    color: colors.accent,
    fontWeight: "300",
  },
  headerCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: "rgba(16, 185, 129, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerIconText: {
    fontSize: 18,
  },
  headerTitle: {
    ...typography.title,
    color: colors.text,
    fontSize: 18,
  },
  progressContainer: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  progressBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  progressStepContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  progressDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  progressDotActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  progressDotCompleted: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  progressNumber: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
  },
  progressNumberActive: {
    color: colors.accent,
  },
  progressCheck: {
    fontSize: 11,
    fontWeight: "bold",
    color: colors.text,
  },
  progressLine: {
    width: 18,
    height: 2,
    backgroundColor: colors.border,
  },
  progressLineActive: {
    backgroundColor: colors.accent,
  },
  progressText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.sm,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
  },
  stepContent: {
    paddingTop: spacing.md,
  },
  stepTitle: {
    ...typography.display,
    fontSize: 24,
    color: colors.text,
  },
  stepDescription: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  fieldGroup: {
    marginBottom: spacing.lg,
  },
  label: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.xs,
    fontWeight: "500",
  },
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
  textArea: {
    minHeight: 100,
    paddingTop: spacing.md,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  chipText: {
    ...typography.bodySmall,
    color: colors.textMuted,
  },
  chipTextActive: {
    color: colors.accent,
    fontWeight: "600",
  },
  servicesList: {
    gap: spacing.sm,
  },
  serviceItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  serviceItemActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.border,
    marginRight: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkmark: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "bold",
  },
  serviceText: {
    ...typography.body,
    color: colors.textMuted,
  },
  serviceTextActive: {
    color: colors.text,
  },
  hint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.md,
    textAlign: "center",
  },
  summaryBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryTitle: {
    ...typography.titleCard,
    color: colors.text,
    marginBottom: spacing.md,
  },
  summaryItem: {
    ...typography.body,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  nextButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  nextButtonText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.text,
  },
  nextButtonArrow: {
    fontSize: 18,
    color: colors.text,
  },
  submitButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: "center",
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    ...typography.body,
    fontWeight: "600",
    color: colors.text,
  },
});
