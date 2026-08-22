/**
 * Weekly Guard Payout Batch
 *
 * Releases confirmed shift earnings to guards once per weekly cycle. A shift is
 * only paid when BOTH conditions hold:
 *   1. The venue's booking payment has cleared (booking.payment_status = 'paid'),
 *      so we are never transferring money we have not collected.
 *   2. The guard's Stripe Connect account can receive payouts.
 *
 * Shifts that are approved but not yet payable (funds not cleared, or Connect
 * not ready) are left as pending escrow rows and retried on the next run. They
 * surface in the admin payments view so ops can chase them.
 *
 * Confirmation (venue confirm or 48h auto-confirm) only APPROVES a shift and
 * writes the pending guard_payout escrow row; this batch is the only place that
 * actually moves money to guards.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { executeGuardPayoutTransfer } from "@/lib/shifts/guardPayoutRelease";
import { isPersonnelPayoutReady } from "@/lib/shifts/payoutReadiness";
import { requireCronAuth } from "@/lib/auth/cronAuth";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const stripeSecretKey = process.env.STRIPE_SECRET_KEY!;

const stripe = new Stripe(stripeSecretKey, { apiVersion: "2026-01-28.clover" });

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request);
  if (denied) return denied;

  try {
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: pendingEscrows, error: escrowErr } = await supabase
      .from("escrow_transactions")
      .select("id, shift_id, amount, booking_id")
      .eq("transaction_type", "guard_payout")
      .eq("status", "pending")
      .limit(500);

    if (escrowErr) {
      console.error("[WEEKLY-PAYOUTS] Escrow query error:", escrowErr);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    let processed = 0;
    let failed = 0;
    let waitingOnFunds = 0;
    let waitingOnConnect = 0;

    for (const escrow of pendingEscrows || []) {
      if (!escrow.shift_id) continue;

      // Only release once the venue's money has actually cleared into the
      // platform. Card-capture bookings are 'paid' at post; card-hold and
      // invoice/DD bookings become 'paid' when captured/collected.
      const { data: booking } = await supabase
        .from("bookings")
        .select("payment_status")
        .eq("id", escrow.booking_id)
        .maybeSingle();

      const fundsCleared =
        (booking as { payment_status?: string } | null)?.payment_status === "paid" ||
        (booking as { payment_status?: string } | null)?.payment_status === "released";

      if (!fundsCleared) {
        waitingOnFunds++;
        continue;
      }

      const { data: shift } = await supabase
        .from("shifts")
        .select("personnel_id, booking_id, dispute_status")
        .eq("id", escrow.shift_id)
        .maybeSingle();

      if (!shift?.personnel_id) continue;

      // Never pay out a shift that is in dispute or under review.
      const disp = (shift as { dispute_status?: string | null }).dispute_status;
      if (disp && disp !== "none") continue;

      const { data: personnel } = await supabase
        .from("personnel")
        .select("user_id")
        .eq("id", shift.personnel_id)
        .maybeSingle();

      if (!personnel?.user_id) continue;

      const payoutReady = await isPersonnelPayoutReady(
        supabase as any,
        personnel.user_id,
      );
      if (!payoutReady) {
        waitingOnConnect++;
        continue;
      }

      const { data: sp } = await supabase
        .from("shift_payments")
        .select("id, personnel_net")
        .eq("shift_id", escrow.shift_id)
        .maybeSingle();

      if (!sp?.id) continue;

      const result = await executeGuardPayoutTransfer({
        supabase,
        stripe,
        shiftId: escrow.shift_id,
        bookingId: escrow.booking_id,
        escrowTransactionId: escrow.id,
        personnelAuthUserId: personnel.user_id,
        payment: {
          id: sp.id,
          personnel_net: sp.personnel_net ?? escrow.amount ?? 0,
        },
      });

      if (result.ok) {
        await supabase.from("notifications").insert({
          user_id: personnel.user_id,
          type: "payment",
          title: "💰 Payment Released!",
          body: `Your shift payment of £${((sp.personnel_net ?? escrow.amount ?? 0) / 100).toFixed(2)} is on its way to your account.`,
          data: {
            shift_id: escrow.shift_id,
            amount: sp.personnel_net ?? escrow.amount,
            weekly_batch: true,
          },
        });
        processed++;
      } else if (!result.skipped) {
        console.error(
          `[WEEKLY-PAYOUTS] Stripe error for escrow ${escrow.id}:`,
          result.error,
        );
        failed++;
      }
    }

    console.log(
      `[WEEKLY-PAYOUTS] processed=${processed} failed=${failed} waitingOnFunds=${waitingOnFunds} waitingOnConnect=${waitingOnConnect}`,
    );

    return NextResponse.json({
      success: true,
      payouts_processed: processed,
      payouts_failed: failed,
      waiting_on_funds: waitingOnFunds,
      waiting_on_connect: waitingOnConnect,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("[WEEKLY-PAYOUTS] Error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
