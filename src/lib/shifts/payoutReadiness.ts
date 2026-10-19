/**
 * Payout readiness gate.
 *
 * A guard may only claim/accept a Shield-paid (venue board) shift once their
 * Stripe Connect account can actually receive money. Without this, guards work
 * shifts that silently cannot be paid out, which is the worst possible support
 * ticket. Agency self-managed shifts are exempt because those guards are paid
 * through the agency's own payroll, not by Shield.
 *
 * Temporary local bypass: set SKIP_PAYOUT_SETUP_GATE=true in .env.local so
 * claims work while Stripe Connect onboarding is unfinished.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export const PAYOUT_SETUP_REQUIRED_MESSAGE =
  "Complete your payout setup before claiming shifts. Add your bank details in Payments so Shield can pay you.";

function isPayoutSetupGateSkipped(): boolean {
  return process.env.SKIP_PAYOUT_SETUP_GATE === "true";
}

/**
 * True only when Stripe reports the connected account can receive payouts.
 * We intentionally require `payouts_enabled` specifically (not the looser
 * "details submitted / onboarding started" flags) because that is the single
 * signal that a transfer will not bounce.
 */
export async function isPersonnelPayoutReady(
  supabase: SupabaseClient,
  personnelAuthUserId: string | null | undefined,
): Promise<boolean> {
  if (isPayoutSetupGateSkipped()) return true;
  if (!personnelAuthUserId) return false;

  const { data } = await supabase
    .from("stripe_accounts")
    .select("payouts_enabled")
    .eq("user_id", personnelAuthUserId)
    .eq("account_type", "personnel")
    .maybeSingle();

  return (data as { payouts_enabled?: boolean } | null)?.payouts_enabled === true;
}
