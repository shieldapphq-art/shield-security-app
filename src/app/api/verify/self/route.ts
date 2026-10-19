/**
 * POST /api/verify/self
 *
 * Self-service SIA verification used by the mobile signup wizard. Unlike
 * /api/verify/status (admin-only), this route lets the *owner* of a personnel
 * record complete their own SIA live-check and, on a name match, flip their
 * verification to "verified" — all under the service-role key so RLS (which has
 * no user UPDATE policy on `verifications`) doesn't block the happy path.
 *
 * Auth: Bearer access token (mobile). Body: { sia_number, first_name?, last_name? }.
 * When first/last name are omitted we fall back to the personnel row.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const SIA_API_URL = "https://api.siachecker.co.uk/v1/licences/verify";
const SIA_API_KEY = process.env.SIA_CHECKER_API_KEY;

function normalize(s: string): string {
  return (s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Same lenient match the verification dashboard uses (allows SIA middle names). */
function namesMatch(
  siaFirst: string,
  siaLast: string,
  enteredFirst: string,
  enteredLast: string,
): boolean {
  const sf = normalize(siaFirst);
  const sl = normalize(siaLast);
  const ef = normalize(enteredFirst);
  const el = normalize(enteredLast);
  if (!ef || !el) return false;
  if (sf === ef && sl === el) return true;
  const sfFirstWord = sf.split(" ")[0];
  if (sfFirstWord === ef && sl === el) return true;
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ valid: false, message: "Unauthorized" }, { status: 401 });
    }
    const token = authHeader.slice(7);
    const admin = createClient(supabaseUrl, supabaseServiceKey);
    const { data: userData } = await admin.auth.getUser(token);
    const user = userData.user;
    if (!user) {
      return NextResponse.json({ valid: false, message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const digits = (body.sia_number || "").replace(/\D/g, "");
    if (!digits || digits.length !== 16) {
      return NextResponse.json(
        { valid: false, message: "Invalid SIA number format. Must be 16 digits." },
        { status: 400 },
      );
    }

    if (!SIA_API_KEY) {
      console.error("[SIA self] SIA_CHECKER_API_KEY not set");
      return NextResponse.json(
        { valid: false, message: "SIA verification is temporarily unavailable." },
        { status: 503 },
      );
    }

    // Resolve the caller's personnel row (owner of the verification).
    const { data: personnel } = await admin
      .from("personnel")
      .select("id, first_name, last_name, display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!personnel?.id) {
      return NextResponse.json(
        { valid: false, message: "No personnel profile found for this account." },
        { status: 404 },
      );
    }

    // Live SIA check.
    const siaRes = await fetch(SIA_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SIA_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ licenceNumber: digits }),
    });
    const siaData = await siaRes.json().catch(() => null);

    if (!siaData || siaRes.status >= 500) {
      return NextResponse.json(
        { valid: false, message: "SIA verification service is temporarily unavailable." },
        { status: 502 },
      );
    }

    if (siaData.status !== "FOUND" || !siaData.licence) {
      return NextResponse.json({
        valid: false,
        matched: false,
        message: siaData.message || "SIA Licence not found on the register.",
        data: null,
      });
    }

    const licence = siaData.licence;
    const isActive = licence.status === "Active";
    const isExpired = licence.expiryDate && new Date(licence.expiryDate) < new Date();
    const data = {
      license_number: licence.licenceNumber,
      first_name: licence.firstName,
      last_name: licence.surname,
      role: licence.role,
      sector: licence.licenceSector,
      status: licence.status,
      expiry_date: licence.expiryDate,
    };

    if (!isActive || isExpired) {
      return NextResponse.json({
        valid: false,
        matched: false,
        message: `Licence is ${licence.status}${isExpired ? " (expired)" : ""}. Only active licences are accepted.`,
        data,
      });
    }

    // Match against the caller's stored profile names, NOT the request body —
    // otherwise an attacker could submit someone else's licence number along
    // with that person's name and get their own account flagged verified.
    // Body names are only a fallback for accounts created before first/last
    // name columns existed (and mid-signup, where the row was just written
    // with those same names anyway).
    const dbFirst = (personnel.first_name as string | null) || "";
    const dbLast = (personnel.last_name as string | null) || "";
    const displayParts = ((personnel.display_name as string | null) || "").trim().split(/\s+/);
    const fallbackFirst = displayParts[0] || (body.first_name as string) || "";
    const fallbackLast =
      displayParts.length > 1
        ? displayParts[displayParts.length - 1]
        : (body.last_name as string) || "";

    const enteredFirst = dbFirst || fallbackFirst;
    const enteredLast = dbLast || fallbackLast;
    const matched = namesMatch(licence.firstName, licence.surname, enteredFirst, enteredLast);

    // Persist licence details on the personnel row regardless of the name match.
    await admin
      .from("personnel")
      .update({
        sia_license_number: digits,
        sia_expiry_date: licence.expiryDate || null,
        sia_verified: matched,
      })
      .eq("id", personnel.id);

    // Ensure a verifications row exists (the personnel insert trigger usually
    // creates one, but don't rely on it), then set the resulting status.
    const nextStatus = matched ? "verified" : "submitted";
    const { data: existing } = await admin
      .from("verifications")
      .select("id")
      .eq("owner_type", "personnel")
      .eq("owner_id", personnel.id)
      .maybeSingle();

    if (existing?.id) {
      await admin
        .from("verifications")
        .update({
          status: nextStatus,
          identity_verified: matched,
          verified_at: matched ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await admin.from("verifications").insert({
        owner_type: "personnel",
        owner_id: personnel.id,
        status: nextStatus,
        identity_verified: matched,
        verified_at: matched ? new Date().toISOString() : null,
      });
    }

    return NextResponse.json({
      valid: true,
      matched,
      status: nextStatus,
      message: matched
        ? "Licence verified and matched to your details."
        : "Licence is valid, but the name doesn't match your details.",
      data,
    });
  } catch (error) {
    console.error("[SIA self] error:", error);
    return NextResponse.json(
      { valid: false, message: "Internal server error during SIA check." },
      { status: 500 },
    );
  }
}
