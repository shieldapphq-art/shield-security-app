import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import Stripe from "stripe";
import { applyDisputeResolvedForVenuePenalty } from "@/lib/shifts/shieldScoreEvents";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const stripeSecretKey = process.env.STRIPE_SECRET_KEY!;

const stripe = new Stripe(stripeSecretKey, { apiVersion: "2026-01-28.clover" });

async function getAuthUserId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const admin = createClient(supabaseUrl, supabaseServiceKey);
    const { data } = await admin.auth.getUser(token);
    return data.user?.id ?? null;
  }
  try {
    const sb = await createServerClient();
    const {
      data: { session },
    } = await sb.auth.getSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .single();

    if (!profile || profile.role !== "admin") {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }

    const body = await request.json();
    const {
      shift_id,
      resolution,
      note,
    }: {
      shift_id?: string;
      resolution?: "resolved_for_venue" | "resolved_for_guard";
      note?: string;
    } = body;

    if (!shift_id || !resolution) {
      return NextResponse.json(
        { error: "shift_id and resolution are required" },
        { status: 400 },
      );
    }

    const { data: shift } = await supabase
      .from("shifts")
      .select("id, booking_id, personnel_id, dispute_status")
      .eq("id", shift_id)
      .single();

    if (!shift) {
      return NextResponse.json({ error: "Shift not found" }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    await supabase
      .from("shifts")
      .update({
        dispute_status: resolution,
        updated_at: nowIso,
      } as any)
      .eq("id", shift_id);

    const { data: payment } = await supabase
      .from("shift_payments")
      .select("id, gross_amount, personnel_net, escrow_status")
      .eq("shift_id", shift_id)
      .maybeSingle();

    let moneyAction: string | null = null;

    if (resolution === "resolved_for_venue") {
      // Venue wins: refund this shift's share to the venue and cancel the guard
      // payout so the weekly batch never releases it.
      if (shift.personnel_id) {
        await applyDisputeResolvedForVenuePenalty({
          supabase: supabase as any,
          shiftId: shift_id,
          personnelId: shift.personnel_id,
        });
      }

      const { data: booking } = await supabase
        .from("bookings")
        .select("stripe_payment_intent_id")
        .eq("id", shift.booking_id)
        .maybeSingle();

      const pi = (booking as { stripe_payment_intent_id?: string | null } | null)
        ?.stripe_payment_intent_id;
      const refundAmount = (payment as { gross_amount?: number } | null)?.gross_amount ?? 0;

      if (pi && refundAmount > 0) {
        try {
          const refund = await stripe.refunds.create({
            payment_intent: pi,
            amount: refundAmount,
            metadata: { shift_id, reason: "dispute_resolved_for_venue" },
          });
          moneyAction = `refunded £${(refundAmount / 100).toFixed(2)} to venue (${refund.id})`;
        } catch (e) {
          console.error("[DISPUTE-RESOLVE] Refund failed:", e);
          moneyAction = "refund_failed";
        }
      }

      if (payment?.id) {
        await supabase
          .from("shift_payments")
          .update({
            status: "refunded",
            escrow_status: "refunded",
            updated_at: nowIso,
          } as any)
          .eq("id", payment.id);
      }

      // Cancel any pending guard payout so the weekly batch skips it.
      await supabase
        .from("escrow_transactions")
        .update({ status: "cancelled", completed_at: nowIso } as any)
        .eq("shift_id", shift_id)
        .eq("transaction_type", "guard_payout")
        .eq("status", "pending");
    } else if (resolution === "resolved_for_guard") {
      // Guard wins: approve the shift and ensure a pending payout exists so the
      // weekly batch releases the money on the next run.
      await supabase
        .from("shifts")
        .update({ venue_confirmed: true, venue_confirmed_at: nowIso, updated_at: nowIso } as any)
        .eq("id", shift_id);

      if (payment?.id) {
        await supabase
          .from("shift_payments")
          .update({ escrow_status: "confirmed", updated_at: nowIso } as any)
          .eq("id", payment.id);

        const { data: existingEscrow } = await supabase
          .from("escrow_transactions")
          .select("id, status")
          .eq("shift_id", shift_id)
          .eq("transaction_type", "guard_payout")
          .maybeSingle();

        if (!existingEscrow) {
          await supabase.from("escrow_transactions").insert({
            booking_id: shift.booking_id,
            shift_id,
            shift_payment_id: payment.id,
            transaction_type: "guard_payout",
            amount: (payment as { personnel_net?: number }).personnel_net ?? 0,
            currency: "gbp",
            from_account: "escrow",
            to_account: "guard",
            status: "pending",
            notes: "Dispute resolved in guard's favour",
          } as any);
        } else if (existingEscrow.status === "cancelled") {
          await supabase
            .from("escrow_transactions")
            .update({ status: "pending", completed_at: null } as any)
            .eq("id", existingEscrow.id);
        }
        moneyAction = "payout scheduled for next weekly run";
      }
    }

    await supabase.from("notifications").insert({
      user_id: userId,
      type: "system",
      title: "Dispute resolved",
      body: `Shift ${shift_id} marked as ${resolution}.${note ? ` Note: ${note}` : ""}`,
      data: { shift_id, resolution, note: note ?? null, money_action: moneyAction },
      is_read: false,
    } as any);

    return NextResponse.json({ success: true, shift_id, resolution, money_action: moneyAction });
  } catch (error) {
    console.error("[DISPUTE-RESOLVE] Error:", error);
    return NextResponse.json({ error: "Failed to resolve dispute" }, { status: 500 });
  }
}

