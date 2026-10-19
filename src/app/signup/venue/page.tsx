"use client";

/**
 * Venue signup — a step-by-step wizard matching the mobile app's flow:
 * business details → address → contact → venue photo → photo ID → password.
 * Photo + ID feed the founder approval queue (user_documents), so web signups
 * can be reviewed exactly like mobile ones.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  AddressAutocomplete,
  type AddressSuggestion,
} from "@/components/forms/AddressAutocomplete";
import { COUNTRIES, DEFAULT_COUNTRY_CODE } from "@/lib/countries";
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
import { uploadIdentityDocument, uploadSignupAvatar, type IdDocKind } from "@/lib/signup/uploads";

const TOTAL_STEPS = 6;

const VENUE_TYPES = [
  { value: "club", label: "Nightclub" },
  { value: "bar", label: "Bar / Pub" },
  { value: "stadium", label: "Stadium / Arena" },
  { value: "event_space", label: "Event Space" },
  { value: "restaurant", label: "Restaurant" },
  { value: "corporate", label: "Corporate Building" },
  { value: "retail", label: "Retail" },
  { value: "other", label: "Other" },
];

export default function VenueSignUp() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [idKind, setIdKind] = useState<IdDocKind>("passport");
  const [idFile, setIdFile] = useState<File | null>(null);

  // Set once the auth user + rows exist, so a failed upload can be retried
  // without creating a duplicate account.
  const createdUserId = useRef<string | null>(null);
  const avatarUploaded = useRef(false);
  const idUploaded = useRef(false);

  const [formData, setFormData] = useState({
    businessName: "",
    companiesHouseNumber: "",
    venueType: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    postcode: "",
    countryCode: DEFAULT_COUNTRY_CODE,
    capacity: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    password: "",
    confirmPassword: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const formDataRef = useRef(formData);
  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      // Manually editing an address field invalidates the saved map pin
      if (name === "addressLine1" || name === "city" || name === "postcode") {
        next.latitude = null;
        next.longitude = null;
      }
      return next;
    });
  };

  const onPickVenueAddress = useCallback((s: AddressSuggestion) => {
    const prev = formDataRef.current;
    setFormData({
      ...prev,
      addressLine1: s.address_line1 || prev.addressLine1,
      city: s.city || prev.city,
      postcode: s.postcode || prev.postcode,
      countryCode: s.country_code ? s.country_code.toUpperCase() : prev.countryCode,
      latitude: s.center[1],
      longitude: s.center[0],
    });
  }, []);

  const geocodeManualAddress = async (
    query: string,
    countryCode: string,
  ): Promise<{ lat: number; lng: number } | null> => {
    if (query.trim().length < 3) return null;
    try {
      const params = new URLSearchParams({ q: query });
      if (countryCode) params.set("country", countryCode.toLowerCase());
      const res = await fetch(`/api/geocode/forward?${params.toString()}`);
      if (!res.ok) return null;
      const data = await res.json();
      const first = Array.isArray(data.results) ? data.results[0] : null;
      if (first?.center && Array.isArray(first.center) && first.center.length === 2) {
        return { lng: first.center[0], lat: first.center[1] };
      }
      return null;
    } catch {
      return null;
    }
  };

  const validateStep = (s: number): string | null => {
    switch (s) {
      case 1:
        if (!formData.businessName.trim()) return "Please enter your business name.";
        return null;
      case 2:
        if (!formData.addressLine1.trim()) return "Please enter your venue's address.";
        if (!formData.city.trim()) return "Please enter your venue's city or town.";
        return null;
      case 3:
        if (!formData.contactName.trim()) return "Please enter your name.";
        if (!formData.contactEmail.includes("@")) return "Please enter a valid email address.";
        return null;
      case 4:
        if (!photoFile) return "A venue photo is required to continue.";
        return null;
      case 5:
        if (!idFile) return "Photo ID is required to continue.";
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

    try {
      const supabase = createClient();
      let userId = createdUserId.current;
      let hasSession = true;

      if (!userId) {
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: formData.contactEmail,
          password: formData.password,
          options: {
            data: { role: "venue", display_name: formData.contactName },
          },
        });
        if (authError) throw authError;
        if (!authData.user) throw new Error("Failed to create account");
        userId = authData.user.id;
        hasSession = !!authData.session;

        const { error: profileError } = await supabase.from("profiles").insert({
          id: userId,
          role: "venue",
          email: formData.contactEmail,
          display_name: formData.contactName,
          phone: formData.contactPhone || null,
          is_verified: false,
          is_active: true,
        });
        if (profileError) {
          console.error("Profile creation error:", JSON.stringify(profileError, null, 2));
        }

        let lat = formData.latitude;
        let lng = formData.longitude;
        if (lat == null || lng == null) {
          const q = [formData.addressLine1, formData.city, formData.postcode]
            .map((s) => s.trim())
            .filter(Boolean)
            .join(", ");
          const geo = await geocodeManualAddress(q, formData.countryCode);
          if (geo) {
            lat = geo.lat;
            lng = geo.lng;
          }
        }

        const baseVenuePayload: Record<string, unknown> = {
          user_id: userId,
          name: formData.businessName,
          type: formData.venueType || null,
          address_line1: formData.addressLine1,
          address_line2: formData.addressLine2 || null,
          city: formData.city || null,
          postcode: formData.postcode || null,
          phone: formData.contactPhone || null,
          email: formData.contactEmail,
          capacity: formData.capacity ? parseInt(formData.capacity) : null,
          is_active: true,
          ...(lat != null && lng != null ? { latitude: lat, longitude: lng } : {}),
        };
        const venuePayload: Record<string, unknown> = {
          ...baseVenuePayload,
          country_code: (formData.countryCode || DEFAULT_COUNTRY_CODE).toUpperCase(),
          companies_house_number: formData.companiesHouseNumber.trim() || null,
        };
        let { error: venueError } = await supabase.from("venues").insert(venuePayload);
        if (venueError && isMissingColumnError(venueError)) {
          console.warn("[Signup] venues missing optional columns — retrying with base payload.");
          ({ error: venueError } = await supabase.from("venues").insert(baseVenuePayload));
        }
        if (venueError) {
          console.error("Venue creation error:", JSON.stringify(venueError, null, 2));
        }

        createdUserId.current = userId;

        // Email confirmation required — uploads need an authenticated session,
        // so they'll finish from the dashboard after the user confirms.
        if (!hasSession) {
          router.push(`/signup/confirm?email=${encodeURIComponent(formData.contactEmail)}`);
          return;
        }
      }

      // Venue photo (doubles as the account avatar). Non-fatal, like mobile.
      if (!avatarUploaded.current && photoFile) {
        try {
          await uploadSignupAvatar(supabase, userId, photoFile);
          avatarUploaded.current = true;
        } catch (e) {
          console.warn("Avatar upload failed:", e);
        }
      }

      // Photo ID is what founder review approves against — this one is fatal
      // and retryable without re-creating the account.
      if (!idUploaded.current && idFile) {
        await uploadIdentityDocument(supabase, userId, idFile, idKind);
        idUploaded.current = true;
      }

      router.push("/d/venue");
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
                  d="M3 21h18M5 21V7a2 2 0 012-2h10a2 2 0 012 2v14M9 21v-4a1 1 0 011-1h4a1 1 0 011 1v4M9 9h.01M15 9h.01M9 13h.01M15 13h.01"
                />
              </svg>
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold text-white">Register your venue</h1>
              <p className="text-sm text-white/45">Verified security, booked in minutes</p>
            </div>
          </div>

          <WizardProgress current={step} total={TOTAL_STEPS} />

          {error && (
            <div className="mb-6 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
              {error}
            </div>
          )}

          {step === 1 && (
            <StepPane stepKey={1} title="Business details" subtitle="Tell us about your venue">
              <div className="space-y-4">
                <div>
                  <Label required>Business Name</Label>
                  <input
                    type="text"
                    name="businessName"
                    value={formData.businessName}
                    onChange={handleChange}
                    placeholder="As registered on Companies House"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label optional>Companies House Number</Label>
                  <input
                    type="text"
                    name="companiesHouseNumber"
                    value={formData.companiesHouseNumber}
                    onChange={handleChange}
                    placeholder="e.g. 12345678"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label optional>Venue Type</Label>
                  <div className="flex flex-wrap gap-2">
                    {VENUE_TYPES.map((t) => (
                      <Chip
                        key={t.value}
                        selected={formData.venueType === t.value}
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            venueType: prev.venueType === t.value ? "" : t.value,
                          }))
                        }
                      >
                        {t.label}
                      </Chip>
                    ))}
                  </div>
                </div>
              </div>
            </StepPane>
          )}

          {step === 2 && (
            <StepPane stepKey={2} title="Venue address" subtitle="Where is your venue located?">
              <div className="space-y-4">
                <div>
                  <Label required>Country</Label>
                  <select
                    name="countryCode"
                    value={formData.countryCode}
                    onChange={handleChange}
                    className={inputCls}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <AddressAutocomplete
                  label="Search address or postcode (fastest)"
                  help="Pick from the list and we'll fill the rest in and save a map pin for guard check-ins."
                  onSelect={onPickVenueAddress}
                  placeholder="Address, postcode, city or place name"
                  country={formData.countryCode.toLowerCase()}
                />

                <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-white/30">
                  <div className="h-px flex-1 bg-white/10" />
                  <span>or enter manually</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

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
                    placeholder="Building, floor, etc."
                    className={inputCls}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label required>City / Town</Label>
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
                    <Label optional>Postcode</Label>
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
                <div>
                  <Label optional>Venue Capacity</Label>
                  <input
                    type="number"
                    name="capacity"
                    value={formData.capacity}
                    onChange={handleChange}
                    placeholder="Maximum capacity"
                    className={inputCls}
                  />
                </div>

                {formData.latitude != null && formData.longitude != null ? (
                  <p className="text-xs text-emerald-400">
                    ✓ Map pin captured — guards will be able to find you for check-in.
                  </p>
                ) : (
                  <p className="text-xs text-white/35">
                    Tip: pick from the search above for the most accurate map pin.
                  </p>
                )}
              </div>
            </StepPane>
          )}

          {step === 3 && (
            <StepPane stepKey={3} title="Contact details" subtitle="How can we reach you?">
              <div className="space-y-4">
                <div>
                  <Label required>Your Name</Label>
                  <input
                    type="text"
                    name="contactName"
                    value={formData.contactName}
                    onChange={handleChange}
                    placeholder="Full name"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label required>Email Address</Label>
                  <input
                    type="email"
                    name="contactEmail"
                    value={formData.contactEmail}
                    onChange={handleChange}
                    placeholder="you@business.com"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label optional>Phone Number</Label>
                  <input
                    type="tel"
                    name="contactPhone"
                    value={formData.contactPhone}
                    onChange={handleChange}
                    placeholder="e.g. 07123 456789"
                    className={inputCls}
                  />
                </div>
              </div>
            </StepPane>
          )}

          {step === 4 && (
            <StepPane
              stepKey={4}
              title="Add a venue photo"
              subtitle="Help agencies and guards recognise your venue at a glance."
            >
              <PhotoStep file={photoFile} onFile={setPhotoFile} variant="venue" />
            </StepPane>
          )}

          {step === 5 && (
            <StepPane
              stepKey={5}
              title="Photo ID"
              subtitle="Upload a passport or driving licence. We verify every venue owner before activation."
            >
              <IdDocStep kind={idKind} onKind={setIdKind} file={idFile} onFile={setIdFile} />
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
                    ["Business", formData.businessName],
                    [
                      "Type",
                      VENUE_TYPES.find((t) => t.value === formData.venueType)?.label ?? "",
                    ],
                    [
                      "Address",
                      [formData.addressLine1, formData.city, formData.postcode]
                        .filter(Boolean)
                        .join(", "),
                    ],
                    ["Contact", formData.contactName],
                    ["Email", formData.contactEmail],
                    ["Venue photo", photoFile ? "Added" : ""],
                    ["Photo ID", idFile ? (idKind === "passport" ? "Passport" : "Driving licence") : ""],
                  ]}
                />
                <p className="text-xs text-white/35">
                  Our team reviews every new venue — you&apos;ll get full access as soon as
                  you&apos;re approved, usually within a day.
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
            nextLabel={
              step === TOTAL_STEPS ? (createdUserId.current ? "Retry" : "Create Account") : undefined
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
