/**
 * Auto-Confirm Shifts Cron Job
 *
 * Runs periodically to auto-confirm shifts that:
 * - Are completed (checked_out)
 * - Not yet confirmed by venue
 * - Not disputed
 * - More than 48 hours since checkout
 *
 * Then processes Stripe transfers for pending guard_payout escrow rows.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { analyzeShiftAttendance } from "@/lib/shifts/attendanceAnalysis";
import { sendPushNotification } from "@/lib/notifications/push-service";
import { requireCronAuth } from "@/lib/auth/cronAuth";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request);
  if (denied) return denied;

  try {
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const cutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const { data: candidates, error: candidatesErr } = await supabase
      .from("shifts")
      .select("id, booking_id, personnel_id, actual_end, dispute_status, venue_confirmed")
      .eq("status", "checked_out")
      .eq("venue_confirmed", false)
      .or("dispute_status.is.null,dispute_status.eq.none")
      .lte("actual_end", cutoffIso)
      .limit(200);

    if (candidatesErr) {
      console.error("[AUTO-CONFIRM] Candidate query error:", candidatesErr);
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    let count = 0;
    let flagged = 0;
    for (const shift of candidates ?? []) {
      const analysis = await analyzeShiftAttendance(supabase as any, shift.id);

      await supabase
        .from("shift_attendance_flags" as any)
        .upsert({
          shift_id: shift.id,
          booking_id: shift.booking_id,
          confidence: analysis.confidence,
          suspicious: analysis.suspicious,
          flag_codes: analysis.flags,
          summary: analysis.summary,
          created_at: new Date().toISOString(),
        }, { onConflict: "shift_id" } as any);

      if (analysis.suspicious) {
        flagged++;
        const { data: booking } = await supabase
          .from("bookings")
          .select("venue_id, event_name")
          .eq("id", shift.booking_id)
          .single();

        if (booking?.venue_id) {
          const { data: venue } = await supabase
            .from("venues")
            .select("user_id, name")
            .eq("id", booking.venue_id)
            .single();

          const venueUserId = (venue as any)?.user_id ?? null;

          if (venueUserId) {
            const title = "Attendance review required";
            const body =
              `We detected unusual attendance signals for "${booking.event_name}". ` +
              "Please confirm or dispute this shift manually.";

            await supabase.from("notifications").insert({
              user_id: venueUserId,
              type: "alert",
              title,
              body,
              data: {
                shift_id: shift.id,
                booking_id: shift.booking_id,
                action: "open_live_checkin",
                flags: analysis.flags,
                confidence: analysis.confidence,
              },
              is_read: false,
            } as any);

            await sendPushNotification({
              userId: venueUserId,
              type: "shift_reminder",
              title,
              body,
              data: {
                reminder_kind: "attendance_review_required",
                shift_id: shift.id,
                booking_id: shift.booking_id,
              },
            });
          }
        }

        await supabase
          .from("shifts")
          .update({
            dispute_status: "under_review",
            updated_at: new Date().toISOString(),
          } as any)
          .eq("id", shift.id);
        continue;
      }

      const confirmedAt = new Date().toISOString();
      await supabase
        .from("shifts")
        .update({
          venue_confirmed: true,
          venue_confirmed_at: confirmedAt,
          auto_confirmed: true,
          updated_at: confirmedAt,
        } as any)
        .eq("id", shift.id);

      const { data: payment } = await supabase
        .from("shift_payments")
        .select("id, personnel_net")
        .eq("shift_id", shift.id)
        .maybeSingle();

      if (payment?.id) {
        await supabase
          .from("shift_payments")
          .update({
            escrow_status: "confirmed",
            venue_confirmed_at: confirmedAt,
            updated_at: confirmedAt,
          } as any)
          .eq("id", payment.id);

        const { data: existingEscrow } = await supabase
          .from("escrow_transactions")
          .select("id")
          .eq("shift_id", shift.id)
          .eq("transaction_type", "guard_payout")
          .eq("status", "pending")
          .maybeSingle();

        if (!existingEscrow) {
          await supabase.from("escrow_transactions").insert({
            booking_id: shift.booking_id,
            shift_id: shift.id,
            shift_payment_id: payment.id,
            transaction_type: "guard_payout",
            amount: payment.personnel_net ?? 0,
            currency: "gbp",
            from_account: "escrow",
            to_account: "guard",
            status: "pending",
            notes: "Auto-confirm after 48h (attendance confidence checks passed)",
          } as any);
        }
      }
      count++;
    }

    console.log(`[AUTO-CONFIRM] Auto-confirmed ${count || 0} shifts`);

    // Payouts are no longer released here. Auto-confirm only APPROVES shifts and
    // leaves a pending guard_payout escrow row; the weekly guard-payout batch
    // (/api/cron/weekly-guard-payouts) releases the money once the venue's
    // payment has cleared and the guard's Connect account can receive it.

    return NextResponse.json({
      success: true,
      shifts_auto_confirmed: count || 0,
      shifts_flagged_for_review: flagged,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("[AUTO-CONFIRM] Error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
