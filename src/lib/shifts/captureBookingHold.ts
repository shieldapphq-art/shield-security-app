/**
 * Card-hold true-up capture.
 *
 * For venues on the 'card_hold' billing method, the booking payment is an
 * authorization (manual capture) placed at post time against an estimate plus a
 * buffer. Once all shifts under the booking have finished and their actual pay
 * is known, we capture the real amount (never more than authorized) and mark the
 * booking paid so the weekly guard-payout batch can release funds.
 *
 * No-ops for card_capture / invoice_dd bookings and for anything not in the
 * 'authorized' state, so it is safe to call unconditionally on completion.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { getStripe } from "@/lib/stripe";

const GRADUATE_AFTER_CLEAN_BOOKINGS = 3;

export async function captureBookingHoldIfNeeded(
  supabase: SupabaseClient,
  bookingId: string,
): Promise<void> {
  const { data: booking } = await supabase
    .from("bookings")
    .select("id, venue_id, payment_status, stripe_payment_intent_id")
    .eq("id", bookingId)
    .maybeSingle();

  const b = booking as
    | {
        id: string;
        venue_id: string | null;
        payment_status: string | null;
        stripe_payment_intent_id: string | null;
      }
    | null;

  if (!b || b.payment_status !== "authorized" || !b.stripe_payment_intent_id) return;

  const { data: payments } = await supabase
    .from("shift_payments")
    .select("gross_amount")
    .eq("booking_id", bookingId);

  const actual = ((payments as { gross_amount?: number }[] | null) ?? []).reduce(
    (sum, p) => sum + (p.gross_amount ?? 0),
    0,
  );
  if (actual <= 0) return;

  try {
    const stripe = await getStripe();
    const pi = await stripe.paymentIntents.retrieve(b.stripe_payment_intent_id);

    // Only authorized PIs can be captured. If it already captured or was
    // cancelled, just reconcile the booking status below.
    if (pi.status === "requires_capture") {
      const captureAmount = Math.min(actual, pi.amount);
      await stripe.paymentIntents.capture(pi.id, {
        amount_to_capture: captureAmount,
      });
      await supabase
        .from("bookings")
        .update({ payment_status: "paid", total_paid: captureAmount })
        .eq("id", bookingId);
    } else if (pi.status === "succeeded") {
      await supabase
        .from("bookings")
        .update({ payment_status: "paid", total_paid: pi.amount_received })
        .eq("id", bookingId);
    } else {
      return;
    }

    // Graduate the venue off manual holds once it has a clean paid history.
    if (b.venue_id) {
      const { data: venue } = await supabase
        .from("venues")
        .select("clean_paid_bookings, billing_method")
        .eq("id", b.venue_id)
        .maybeSingle();
      const v = venue as
        | { clean_paid_bookings?: number; billing_method?: string }
        | null;
      const nextCount = (v?.clean_paid_bookings ?? 0) + 1;
      const shouldGraduate =
        v?.billing_method === "card_hold" && nextCount >= GRADUATE_AFTER_CLEAN_BOOKINGS;
      await supabase
        .from("venues")
        .update({
          clean_paid_bookings: nextCount,
          ...(shouldGraduate ? { billing_method: "card_capture" } : {}),
        })
        .eq("id", b.venue_id);
    }
  } catch (e) {
    console.error("[captureBookingHold] capture failed for booking", bookingId, e);
  }
}
