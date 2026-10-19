"use client";

/**
 * Security professional signup — a step-by-step wizard matching the mobile
 * app's flow: who you are → photo → photo ID → SIA licence → experience →
 * password. The SIA licence is checked live against the official register via
 * POST /api/verify/self, and the photo + ID feed the founder approval queue so
 * web signups can be reviewed exactly like mobile ones.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SECURITY_ROLES, normaliseRole, type SecurityRoleId } from "@/lib/roles";
import {
  AddressAutocomplete,
  type AddressSuggestion,
} from "@/components/forms/AddressAutocomplete";
import { isMissingColumnError } from "@/lib/postgresErrors";
import {
  Chip,
  inputCls,
  Label,
  StepPane,
  SummaryCard,
  WizardFooter,
  WizardProgress,
} from "@/components/signup/wizard";
import { IdDocStep, PhotoStep } from "@/components/signup/FileSteps";
import { formatSIANumber, siaDigits, verifySiaSelf } from "@/lib/signup/sia";
import { uploadIdentityDocument, uploadSignupAvatar, type IdDocKind } from "@/lib/signup/uploads";

const TOTAL_STEPS = 6;
const SIA_STEP = 4;

const EXPERIENCE_OPTIONS = [
  { value: "0", label: "Less than 1 year" },
  { value: "1", label: "1–2 years" },
  { value: "3", label: "3–5 years" },
  { value: "6", label: "6–10 years" },
  { value: "10", label: "10+ years" },
];

export default function PersonnelSignUp() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyFailed, setVerifyFailed] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [idKind, setIdKind] = useState<IdDocKind>("passport");
  const [idFile, setIdFile] = useState<File | null>(null);

  // Set once the auth user + rows exist, so a failed upload or SIA check can be
  // retried without creating a duplicate account.
  const createdUserId = useRef<string | null>(null);
  const avatarUploaded = useRef(false);
  const idUploaded = useRef(false);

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
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const formDataRef = useRef(formData);
  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  const certificationOptions = SECURITY_ROLES.map((role) => ({
    value: role.id,
    label: `SIA ${role.label}`,
  }));

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === "siaLicenseNumber" ? formatSIANumber(value) : value,
    }));
  };

  const onPickAddress = useCallback((s: AddressSuggestion) => {
    const prev = formDataRef.current;
    setFormData({
      ...prev,
      addressLine1: s.address_line1 || prev.addressLine1,
      city: s.city || prev.city,
      postcode: s.postcode || prev.postcode,
      latitude: s.center[1],
      longitude: s.center[0],
    });
  }, []);

  const toggleCert = (cert: string) => {
    setFormData((prev) => ({
      ...prev,
      certifications: prev.certifications.includes(cert)
        ? prev.certifications.filter((c) => c !== cert)
        : [...prev.certifications, cert],
    }));
  };

  const validateStep = (s: number): string | null => {
    switch (s) {
      case 1:
        if (!formData.firstName.trim() || !formData.lastName.trim())
          return "Please enter your legal first and last name — it must match your SIA licence.";
        if (!formData.email.includes("@")) return "Please enter a valid email address.";
        if (!formData.addressLine1.trim()) return "Please enter your address.";
        if (!formData.city.trim()) return "Please enter your city.";
        if (!formData.postcode.trim()) return "Please enter your postcode.";
        return null;
      case 2:
        if (!photoFile) return "A profile photo is required to continue.";
        return null;
      case 3:
        if (!idFile) return "Photo ID is required to continue.";
        return null;
      case 4:
        if (siaDigits(formData.siaLicenseNumber).length !== 16)
          return "Your SIA licence number must be 16 digits.";
        if (!formData.siaExpiryDate) return "Please enter your licence expiry date.";
        return null;
      case 6:
        if (formData.password.length < 8) return "Password must be at least 8 characters.";
        if (formData.password !== formData.confirmPassword) return "Passwords do not match.";
        return null;
      default:
        return null;
    }
  };

  const goNext = () => {
    // After a failed SIA check the footer button becomes "Retry verification"
    // on the SIA step and resubmits instead of advancing.
    if (verifyFailed && step === SIA_STEP) {
      const problem = validateStep(SIA_STEP);
      if (problem) {
        setError(problem);
        return;
      }
      setError(null);
      void handleSubmit();
      return;
    }
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    if (step < TOTAL_STEPS) {
      setStep(step + 1);
      return;
    }
    void handleSubmit();
  };

  const goBack = () => {
    setError(null);
    if (step > 1) setStep(step - 1);
  };

  const handleSubmit = async () => {
    setError(null);
    setIsLoading(true);

    const fullName = `${formData.firstName.trim()} ${formData.lastName.trim()}`.trim();

    try {
      const supabase = createClient();
      let userId = createdUserId.current;
      let hasSession = true;

      if (!userId) {
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: formData.email,
          password: formData.password,
          options: {
            data: { role: "personnel", display_name: fullName },
          },
        });
        if (authError) throw authError;
        if (!authData.user) throw new Error("Failed to create account");
        userId = authData.user.id;
        hasSession = !!authData.session;

        const { error: profileError } = await supabase.from("profiles").insert({
          id: userId,
          role: "personnel",
          email: formData.email,
          display_name: fullName,
          phone: formData.phone || null,
          is_verified: false,
          is_active: true,
        });
        if (profileError) {
          console.error("Profile creation error:", JSON.stringify(profileError, null, 2));
        }

        const skills = formData.certifications
          .map((c) => normaliseRole(c))
          .filter((c): c is SecurityRoleId => c !== null);

        const basePersonnelPayload: Record<string, unknown> = {
          user_id: userId,
          display_name: fullName,
          bio: formData.bio || null,
          city: formData.city || "Birmingham",
          postcode: formData.postcode || null,
          hourly_rate: 16.0,
          experience_years: formData.experienceYears ? parseInt(formData.experienceYears) : 0,
          skills,
          sia_license_number: siaDigits(formData.siaLicenseNumber) || null,
          sia_expiry_date: formData.siaExpiryDate || null,
          sia_verified: false,
          dbs_verified: false,
          right_to_work_verified: false,
          max_travel_distance: 10,
          night_shifts_ok: true,
          weekend_only: false,
          is_active: true,
          is_available: true,
          ...(formData.latitude != null && formData.longitude != null
            ? { latitude: formData.latitude, longitude: formData.longitude }
            : {}),
        };
        // Extra columns some databases have (mobile writes these too); fall
        // back to the base payload when the columns don't exist.
        const fullPersonnelPayload: Record<string, unknown> = {
          ...basePersonnelPayload,
          first_name: formData.firstName.trim(),
          last_name: formData.lastName.trim(),
          phone: formData.phone || null,
          address_line1: formData.addressLine1 || null,
          address_line2: formData.addressLine2 || null,
        };

        let { error: personnelError } = await supabase
          .from("personnel")
          .insert(fullPersonnelPayload);
        if (personnelError && isMissingColumnError(personnelError)) {
          console.warn("[Signup] personnel missing optional columns — retrying with base payload.");
          ({ error: personnelError } = await supabase
            .from("personnel")
            .insert(basePersonnelPayload));
        }
        if (personnelError) {
          console.error("Personnel creation error:", JSON.stringify(personnelError, null, 2));
        }

        createdUserId.current = userId;

        // Email confirmation required — uploads and the SIA check need an
        // authenticated session, so they'll finish after the user confirms.
        if (!hasSession) {
          router.push(`/signup/confirm?email=${encodeURIComponent(formData.email)}`);
          return;
        }
      }

      // Profile photo. Non-fatal, like mobile.
      if (!avatarUploaded.current && photoFile) {
        try {
          await uploadSignupAvatar(supabase, userId, photoFile);
          avatarUploaded.current = true;
        } catch (e) {
          console.warn("Avatar upload failed:", e);
        }
      }

      // Photo ID feeds founder review — fatal and retryable without
      // re-creating the account.
      if (!idUploaded.current && idFile) {
        await uploadIdentityDocument(supabase, userId, idFile, idKind);
        idUploaded.current = true;
      }

      // Live SIA register check + name match.
      const result = await verifySiaSelf(supabase, {
        siaNumber: formData.siaLicenseNumber,
        firstName: formData.firstName,
        lastName: formData.lastName,
      });

      if (result.valid && result.matched) {
        router.push("/d/personnel");
        return;
      }

      setVerifyFailed(true);
      setStep(SIA_STEP);
      setError(
        result.message ||
          "We couldn't verify your SIA licence. Check the number matches your legal name and try again.",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="marketing relative flex min-h-screen flex-col items-center justify-center bg-[#070a10] px-4 py-16">
      <div className="w-full max-w-xl">
        <Link
          href="/signup"
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/40 transition hover:text-white"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to role selection
        </Link>

        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-8">
          <div className="mb-8 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-shield-500/15 text-shield-400">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                />
              </svg>
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold text-white">Join as security</h1>
              <p className="text-sm text-white/45">Claim shifts, check in from your phone, get paid fast</p>
            </div>
          </div>

          <WizardProgress current={step} total={TOTAL_STEPS} />

          {error && (
            <div className="mb-6 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
              {error}
            </div>
          )}

          {step === 1 && (
            <StepPane
              stepKey={1}
              title="Who you are"
              subtitle="Use your legal name — it must match your SIA licence."
            >
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label required>First Name</Label>
                    <input
                      type="text"
                      name="firstName"
                      value={formData.firstName}
                      onChange={handleChange}
                      placeholder="Legal first name"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label required>Last Name</Label>
                    <input
                      type="text"
                      name="lastName"
                      value={formData.lastName}
                      onChange={handleChange}
                      placeholder="Legal last name"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label required>Email Address</Label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="you@email.com"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label optional>Phone Number</Label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="e.g. 07123 456789"
                      className={inputCls}
                    />
                  </div>
                </div>

                <AddressAutocomplete
                  label="Search your address (fastest)"
                  help="Pick from the list and we'll fill the rest in."
                  onSelect={onPickAddress}
                  placeholder="Address or postcode"
                  country="gb"
                />

                <div>
                  <Label required>Address Line 1</Label>
                  <input
                    type="text"
                    name="addressLine1"
                    value={formData.addressLine1}
                    onChange={handleChange}
                    placeholder="Street address"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label optional>Address Line 2</Label>
                  <input
                    type="text"
                    name="addressLine2"
                    value={formData.addressLine2}
                    onChange={handleChange}
                    placeholder="Flat, building, etc."
                    className={inputCls}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label required>City</Label>
                    <input
                      type="text"
                      name="city"
                      value={formData.city}
                      onChange={handleChange}
                      placeholder="e.g. Birmingham"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label required>Postcode</Label>
                    <input
                      type="text"
                      name="postcode"
                      value={formData.postcode}
                      onChange={handleChange}
                      placeholder="e.g. B1 1AA"
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>
            </StepPane>
          )}

          {step === 2 && (
            <StepPane
              stepKey={2}
              title="Add your photo"
              subtitle="Venues see this on your profile when you claim shifts."
            >
              <PhotoStep file={photoFile} onFile={setPhotoFile} variant="guard" />
            </StepPane>
          )}

          {step === 3 && (
            <StepPane
              stepKey={3}
              title="Photo ID"
              subtitle="Upload a passport or driving licence. We verify every guard before activation."
            >
              <IdDocStep kind={idKind} onKind={setIdKind} file={idFile} onFile={setIdFile} />
            </StepPane>
          )}

          {step === 4 && (
            <StepPane
              stepKey={4}
              title="SIA licence"
              subtitle="Enter your 16-digit SIA licence number. We check it live against the official SIA register and match it to your name."
            >
              <div className="space-y-4">
                <div>
                  <Label required>SIA Licence Number</Label>
                  <input
                    type="text"
                    name="siaLicenseNumber"
                    value={formData.siaLicenseNumber}
                    onChange={handleChange}
                    inputMode="numeric"
                    maxLength={19}
                    placeholder="1234-5678-9012-3456"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label required>Licence Expiry Date</Label>
                  <input
                    type="date"
                    name="siaExpiryDate"
                    value={formData.siaExpiryDate}
                    onChange={handleChange}
                    className={inputCls}
                  />
                </div>
                {verifyFailed && (
                  <button
                    type="button"
                    onClick={() => router.push("/d/personnel")}
                    className="text-xs text-white/40 underline-offset-2 transition hover:text-white/70 hover:underline"
                  >
                    Continue without verification — our team will check your licence manually.
                  </button>
                )}
              </div>
            </StepPane>
          )}

          {step === 5 && (
            <StepPane stepKey={5} title="Experience" subtitle="Optional — you can complete this later.">
              <div className="space-y-6">
                <div>
                  <Label optional>Certifications</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {certificationOptions.map((cert) => {
                      const selected = formData.certifications.includes(cert.value);
                      return (
                        <button
                          key={cert.value}
                          type="button"
                          onClick={() => toggleCert(cert.value)}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                            selected
                              ? "border-shield-500 bg-shield-500/10"
                              : "border-white/10 bg-white/[0.03] hover:border-white/25"
                          }`}
                        >
                          <div
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition ${
                              selected ? "border-shield-500 bg-shield-500" : "border-white/25"
                            }`}
                          >
                            {selected && (
                              <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          <span className="text-sm text-white/75">{cert.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <Label optional>Years of Experience</Label>
                  <div className="flex flex-wrap gap-2">
                    {EXPERIENCE_OPTIONS.map((o) => (
                      <Chip
                        key={o.value}
                        selected={formData.experienceYears === o.value}
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            experienceYears: prev.experienceYears === o.value ? "" : o.value,
                          }))
                        }
                      >
                        {o.label}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div>
                  <Label optional>About You</Label>
                  <textarea
                    name="bio"
                    value={formData.bio}
                    onChange={handleChange}
                    rows={3}
                    placeholder="Tell venues about your experience, specialties, and what makes you a great fit..."
                    className={`${inputCls} resize-none`}
                  />
                </div>
              </div>
            </StepPane>
          )}

          {step === 6 && (
            <StepPane stepKey={6} title="Create password" subtitle="Secure your account — almost done.">
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label required>Password</Label>
                    <input
                      type="password"
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      minLength={8}
                      placeholder="Min 8 characters"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label required>Confirm Password</Label>
                    <input
                      type="password"
                      name="confirmPassword"
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      placeholder="Repeat password"
                      className={inputCls}
                    />
                  </div>
                </div>
                <SummaryCard
                  rows={[
                    ["Name", `${formData.firstName} ${formData.lastName}`.trim()],
                    ["Email", formData.email],
                    [
                      "Address",
                      [formData.addressLine1, formData.city, formData.postcode]
                        .filter(Boolean)
                        .join(", "),
                    ],
                    ["SIA licence", formData.siaLicenseNumber],
                    ["Photo", photoFile ? "Added" : ""],
                    ["Photo ID", idFile ? (idKind === "passport" ? "Passport" : "Driving licence") : ""],
                  ]}
                />
                <p className="text-xs text-white/35">
                  We&apos;ll check your SIA licence live against the official register when you
                  create your account. Our team then reviews your ID — you&apos;ll get full
                  access as soon as you&apos;re approved.
                </p>
              </div>
            </StepPane>
          )}

          <WizardFooter
            step={step}
            total={TOTAL_STEPS}
            onBack={goBack}
            onNext={goNext}
            loading={isLoading}
            loadingLabel={verifyFailed ? "Verifying licence..." : "Creating account..."}
            nextLabel={
              verifyFailed && step === SIA_STEP
                ? "Retry verification"
                : step === TOTAL_STEPS
                  ? createdUserId.current
                    ? "Retry"
                    : "Create Account"
                  : undefined
            }
          />
        </div>

        <p className="mt-6 text-center text-sm text-white/35">
          Already have an account?{" "}
          <Link href="/login" className="text-shield-400 transition hover:text-shield-300">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
