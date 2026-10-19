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
import { SECURITY_ROLES } from "../../lib/roles";
import {
  PermissionsStep,
  permissionsReady,
  type PermissionsCapture,
} from "../../components/auth/PermissionsStep";
import { OnboardingPhotoStep, type StagedPhoto } from "../../components/onboarding/OnboardingPhotoStep";
import { OnboardingIdStep } from "../../components/onboarding/OnboardingIdStep";
import { SiaLicenceStep } from "../../components/onboarding/SiaLicenceStep";
import { AddressFields } from "../../components/onboarding/AddressFields";
import { uploadProfileAvatar } from "../../lib/uploadAvatar";
import {
  uploadIdentityDocument,
  type StagedIdDoc,
} from "../../lib/uploadIdentityDoc";
import { siaDigits, verifySiaSelf } from "../../lib/onboarding/sia";
import { isMissingColumnError } from "../../lib/postgresErrors";
import { useAuthStore } from "../../stores";

const TOTAL_STEPS = 7;

// Only the roles someone can be booked for. Certificates such as First Aid are
// uploaded under Documents instead, where they can actually be verified.
const certificationOptions = SECURITY_ROLES.map((role) => ({
  value: role.id,
  label: `SIA ${role.label}`,
}));

const experienceOptions = [
  { value: "0", label: "Less than 1 year" },
  { value: "1", label: "1-2 years" },
  { value: "3", label: "3-5 years" },
  { value: "6", label: "6-10 years" },
  { value: "10", label: "10+ years" },
];

function toISODate(dateStr: string): string | null {
  if (!dateStr) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const match = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return dateStr;
}

export default function PersonnelSignUp() {
  const insets = useSafeAreaInsets();
  const [currentStep, setCurrentStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [permissionsCapture, setPermissionsCapture] = useState<PermissionsCapture | null>(null);
  const [photo, setPhoto] = useState<StagedPhoto | null>(null);
  const [idDoc, setIdDoc] = useState<StagedIdDoc | null>(null);
  const [latLng, setLatLng] = useState<{ lat: number; lng: number } | null>(null);
  const [siaError, setSiaError] = useState<string | null>(null);
  // Once the auth user + rows exist, retries only re-run the SIA check.
  const [createdUserId, setCreatedUserId] = useState<string | null>(null);
  const [existingOauthUser, setExistingOauthUser] = useState(false);
  const loadAuth = useAuthStore((s) => s.loadAuth);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    postcode: "",
    siaLicenseNumber: "",
    siaExpiryDate: "",
    certifications: [] as string[],
    experienceYears: "",
    bio: "",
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
      const full =
        (typeof meta.full_name === "string" && meta.full_name) ||
        (typeof meta.display_name === "string" && meta.display_name) ||
        "";
      const parts = full.trim().split(/\s+/);
      setFormData((prev) => ({
        ...prev,
        email: data.user!.email ?? prev.email,
        firstName: parts[0] || prev.firstName,
        lastName: parts.slice(1).join(" ") || prev.lastName,
      }));
    })();
  }, []);

  const updateField = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const patchAddress = (patch: Partial<{ addressLine1: string; addressLine2: string; city: string; postcode: string }>) => {
    setFormData((prev) => ({ ...prev, ...patch }));
  };

  const toggleCert = (cert: string) => {
    setFormData((prev) => ({
      ...prev,
      certifications: prev.certifications.includes(cert)
        ? prev.certifications.filter((c) => c !== cert)
        : [...prev.certifications, cert],
    }));
  };

  const fullName = `${formData.firstName.trim()} ${formData.lastName.trim()}`.trim();

  const validateStep = (step: number): boolean => {
    switch (step) {
      case 1:
        if (!formData.firstName.trim() || !formData.lastName.trim()) {
          Alert.alert("Required", "Please enter your legal first and last name.");
          return false;
        }
        if (!formData.email.trim() || !formData.email.includes("@")) {
          Alert.alert("Required", "Please enter a valid email address.");
          return false;
        }
        if (!formData.addressLine1.trim() || !formData.city.trim() || !formData.postcode.trim()) {
          Alert.alert("Required", "Please enter your full address.");
          return false;
        }
        return true;
      case 2:
        if (!photo) {
          Alert.alert("Photo required", "Please add a profile photo to continue.");
          return false;
        }
        return true;
      case 3:
        if (!idDoc) {
          Alert.alert("Photo ID required", "Please upload a passport or driving licence.");
          return false;
        }
        return true;
      case 4:
        if (siaDigits(formData.siaLicenseNumber).length !== 16) {
          Alert.alert("SIA licence", "Please enter your full 16-digit SIA licence number.");
          return false;
        }
        if (!formData.siaExpiryDate.trim()) {
          Alert.alert("SIA licence", "Please enter your licence expiry date.");
          return false;
        }
        return true;
      case 5:
        return true;
      case 6: {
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
      }
      case 7:
        if (!permissionsReady(permissionsCapture, true, "always")) {
          Alert.alert(
            "Permissions required",
            "Please enable notifications and Always location to finish creating your account."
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
    if (!validateStep(3) || !validateStep(6) || !validateStep(7)) return;
    if (!supabase || !idDoc) return;
    const sb = supabase;

    setIsLoading(true);
    setSiaError(null);
    try {
      let userId = createdUserId;
      let email = formData.email.trim();

      // 1. Resolve auth user + create profile rows once. Retries skip to verify.
      if (!userId) {
        const { data: existing } = await sb.auth.getUser();
        if (existing.user) {
          userId = existing.user.id;
          email = email || existing.user.email || "";
          await sb.auth.updateUser({
            data: { role: "personnel", display_name: fullName },
          });
        } else {
          const { data: authData, error: authError } = await sb.auth.signUp({
            email: formData.email,
            password: formData.password,
            options: { data: { role: "personnel", display_name: fullName } },
          });
          if (authError) throw authError;
          if (!authData.user) throw new Error("Failed to create account");
          userId = authData.user.id;
          email = formData.email;
        }

        const { error: profileError } = await sb.from("profiles").upsert({
          id: userId,
          user_id: userId,
          email,
          role: "personnel",
          display_name: fullName,
        });
        if (profileError) {
          console.error("Profile upsert error:", profileError);
          throw new Error("Failed to create profile");
        }

        const personnelBase = {
          user_id: userId,
          display_name: fullName,
          city: formData.city.trim(),
          postcode: formData.postcode.trim() || null,
          skills: formData.certifications,
          experience_years: formData.experienceYears ? parseInt(formData.experienceYears, 10) : 0,
          bio: formData.bio.trim() || null,
        };
        const personnelFull = {
          ...personnelBase,
          first_name: formData.firstName.trim(),
          last_name: formData.lastName.trim(),
          phone: formData.phone.trim() || null,
          address_line1: formData.addressLine1.trim() || null,
          address_line2: formData.addressLine2.trim() || null,
          latitude: latLng?.lat ?? null,
          longitude: latLng?.lng ?? null,
          sia_license_number: siaDigits(formData.siaLicenseNumber) || null,
          sia_expiry_date: toISODate(formData.siaExpiryDate.trim()),
          notifications_granted_at: permissionsCapture?.notifications.grantedAt ?? null,
          location_permission: permissionsCapture?.location.level ?? null,
          location_granted_at: permissionsCapture?.location.grantedAt ?? null,
        };

        let { error: personnelError } = await sb.from("personnel").insert(personnelFull);
        if (personnelError && isMissingColumnError(personnelError)) {
          const retry = await sb.from("personnel").insert(personnelBase);
          personnelError = retry.error;
        }
        if (personnelError) {
          console.error("Personnel insert error:", personnelError);
          throw new Error("Failed to create your profile. Please try again.");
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
            console.warn("[Signup] avatar upload failed:", e);
          }
        }

        try {
          await uploadIdentityDocument(sb, userId, idDoc);
        } catch (e) {
          console.warn("[Signup] guard ID upload failed:", e);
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

        setCreatedUserId(userId);
      }

      // 2. Live SIA check + verified flip (must be authenticated).
      setVerifying(true);
      const result = await verifySiaSelf({
        siaNumber: formData.siaLicenseNumber,
        firstName: formData.firstName,
        lastName: formData.lastName,
      });
      setVerifying(false);

      if (result.valid && result.matched) {
        await loadAuth();
        router.replace("/(tabs)/explore");
        return;
      }

      // Soft fail — keep them out of the app and back on the SIA step to fix it.
      setSiaError(
        result.matched === false && result.valid
          ? "Your name doesn't match the SIA licence. Check your legal name and licence number."
          : result.message || "We couldn't verify your SIA licence. Please check the number and try again."
      );
      setCurrentStep(4);
      Alert.alert("Verification needed", siaErrorMessage(result));
    } catch (err: any) {
      setVerifying(false);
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
      <Text style={styles.stepTitle}>Who you are</Text>
      <Text style={styles.stepDescription}>Use your legal name — it must match your SIA licence.</Text>

      <View style={styles.row}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>Legal First Name *</Text>
          <TextInput
            style={styles.input}
            value={formData.firstName}
            onChangeText={(v) => updateField("firstName", v)}
            placeholder="e.g. John"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            autoFocus
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1, marginLeft: spacing.md }]}>
          <Text style={styles.label}>Legal Last Name *</Text>
          <TextInput
            style={styles.input}
            value={formData.lastName}
            onChangeText={(v) => updateField("lastName", v)}
            placeholder="e.g. Smith"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Email Address *</Text>
        <TextInput
          style={styles.input}
          value={formData.email}
          onChangeText={(v) => updateField("email", v)}
          placeholder="you@email.com"
          placeholderTextColor={colors.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Phone Number</Text>
        <TextInput
          style={styles.input}
          value={formData.phone}
          onChangeText={(v) => updateField("phone", v)}
          placeholder="e.g. 07123 456789"
          placeholderTextColor={colors.textMuted}
          keyboardType="phone-pad"
        />
      </View>

      <AddressFields
        value={{
          addressLine1: formData.addressLine1,
          addressLine2: formData.addressLine2,
          city: formData.city,
          postcode: formData.postcode,
        }}
        onChange={patchAddress}
        onLatLng={(lat, lng) => setLatLng({ lat, lng })}
      />
    </View>
  );

  const renderStep2 = () => (
    <OnboardingPhotoStep variant="guard" displayName={fullName} value={photo} onChange={setPhoto} />
  );

  const renderStep3 = () => <OnboardingIdStep value={idDoc} onChange={setIdDoc} />;

  const renderStep4 = () => (
    <SiaLicenceStep
      siaNumber={formData.siaLicenseNumber}
      siaExpiry={formData.siaExpiryDate}
      onChangeNumber={(v) => updateField("siaLicenseNumber", v)}
      onChangeExpiry={(v) => updateField("siaExpiryDate", v)}
      error={siaError}
    />
  );

  const renderStep5 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Experience</Text>
      <Text style={styles.stepDescription}>Optional — you can complete this later.</Text>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Certifications</Text>
        <View style={styles.certsList}>
          {certificationOptions.map((cert) => (
            <TouchableOpacity
              key={cert.value}
              style={[styles.certItem, formData.certifications.includes(cert.value) && styles.certItemActive]}
              onPress={() => toggleCert(cert.value)}
            >
              <View style={[styles.checkbox, formData.certifications.includes(cert.value) && styles.checkboxActive]}>
                {formData.certifications.includes(cert.value) && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={[styles.certText, formData.certifications.includes(cert.value) && styles.certTextActive]}>
                {cert.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Years of Experience</Text>
        <View style={styles.expGrid}>
          {experienceOptions.map((exp) => (
            <TouchableOpacity
              key={exp.value}
              style={[styles.expChip, formData.experienceYears === exp.value && styles.expChipActive]}
              onPress={() => updateField("experienceYears", exp.value)}
            >
              <Text style={[styles.expChipText, formData.experienceYears === exp.value && styles.expChipTextActive]}>
                {exp.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>About You</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={formData.bio}
          onChangeText={(v) => updateField("bio", v)}
          placeholder="Tell venues about your experience..."
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
      </View>
    </View>
  );

  const renderStep6 = () => (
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
        <Text style={styles.summaryItem}>🛡️ {fullName}</Text>
        <Text style={styles.summaryItem}>📍 {formData.city}</Text>
        <Text style={styles.summaryItem}>📧 {formData.email}</Text>
        <Text style={styles.summaryItem}>🪪 SIA {formData.siaLicenseNumber}</Text>
      </View>
    </View>
  );

  const renderStep7 = () => (
    <PermissionsStep requireLocation locationMode="always" onChange={setPermissionsCapture} submitting={isLoading} />
  );

  const submitDisabled = isLoading || !permissionsReady(permissionsCapture, true, "always");

  if (verifying) {
    return (
      <View style={[styles.container, styles.verifyingWrap]}>
        <View style={styles.verifyingIconWrap}>
          <Text style={styles.verifyingIcon}>🛡️</Text>
        </View>
        <ActivityIndicator size="large" color={colors.accent} style={{ marginBottom: spacing.lg }} />
        <Text style={styles.verifyingTitle}>Verifying your licence…</Text>
        <Text style={styles.verifyingSubtitle}>
          Checking your details against the SIA register. This only takes a moment.
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.headerIcon}>
            <Text style={styles.headerIconText}>🛡️</Text>
          </View>
          <Text style={styles.headerTitle}>Join as Security</Text>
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
              <Text style={styles.submitButtonText}>{createdUserId ? "Retry verification" : "Create Account"}</Text>
            )}
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function siaErrorMessage(result: { valid: boolean; matched?: boolean; message: string }): string {
  if (result.valid && result.matched === false) {
    return "Your name doesn't match the SIA licence on the register. Check your legal name and licence number, then try again.";
  }
  return result.message || "We couldn't verify your SIA licence. Please check the number and try again.";
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  verifyingWrap: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  verifyingIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xxl,
  },
  verifyingIcon: { fontSize: 40 },
  verifyingTitle: { ...typography.display, fontSize: 22, color: colors.text, marginBottom: spacing.sm, textAlign: "center" },
  verifyingSubtitle: { ...typography.body, color: colors.textMuted, textAlign: "center", lineHeight: 24 },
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
    width: 28,
    height: 28,
    borderRadius: 14,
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
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
  },
  progressNumberActive: {
    color: colors.accent,
  },
  progressCheck: {
    fontSize: 12,
    fontWeight: "bold",
    color: colors.text,
  },
  progressLine: {
    width: 24,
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
  row: {
    flexDirection: "row",
  },
  certsList: {
    gap: spacing.sm,
  },
  certItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  certItemActive: {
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
  certText: {
    ...typography.body,
    color: colors.textMuted,
  },
  certTextActive: {
    color: colors.text,
  },
  expGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  expChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  expChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  expChipText: {
    ...typography.bodySmall,
    color: colors.textMuted,
  },
  expChipTextActive: {
    color: colors.accent,
    fontWeight: "600",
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
