/**
 * Shared SIA helpers for signup + verification so both surfaces format and
 * verify licences the same way. The live check + verified flip runs through
 * POST /api/verify/self (bearer authenticated) so a brand-new guard can verify
 * themselves during signup without an admin in the loop.
 */

import { fetchApi } from "../api";
import { supabase } from "../supabase";

export function formatSIANumber(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 16);
  const parts = [
    digits.slice(0, 4),
    digits.slice(4, 8),
    digits.slice(8, 12),
    digits.slice(12, 16),
  ].filter(Boolean);
  return parts.join("-");
}

export function formatExpiryDate(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function siaDigits(text: string): string {
  return text.replace(/\D/g, "");
}

export type SelfVerifyResult = {
  valid: boolean;
  matched?: boolean;
  status?: "verified" | "submitted";
  message: string;
  data?: {
    license_number: string;
    first_name: string;
    last_name: string;
    role: string;
    sector: string;
    status: string;
    expiry_date: string;
  } | null;
};

/**
 * Run the SIA live-check for the signed-in guard and, on a name match, flip
 * their verification to "verified" server-side. Must be called while
 * authenticated (after supabase.auth.signUp) and after the personnel row exists.
 */
export async function verifySiaSelf(params: {
  siaNumber: string;
  firstName: string;
  lastName: string;
}): Promise<SelfVerifyResult> {
  const digits = siaDigits(params.siaNumber);
  if (digits.length !== 16) {
    return { valid: false, message: "SIA licence must be 16 digits." };
  }

  if (!supabase) {
    return { valid: false, message: "Not connected. Please try again." };
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { valid: false, message: "Please log in again to verify." };
  }

  try {
    const res = await fetchApi("/api/verify/self", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        sia_number: digits,
        first_name: params.firstName,
        last_name: params.lastName,
      }),
    });
    const json = (await res.json().catch(() => null)) as SelfVerifyResult | null;
    if (!json) {
      return { valid: false, message: "Could not reach verification service." };
    }
    return json;
  } catch {
    return {
      valid: false,
      message: "Could not reach verification service. Check your connection.",
    };
  }
}
