/**
 * Venue reviews a guard's selfie check-in.
 * confirm — mark selfie matched
 * reject  — reverse check-in (status → accepted) so they must check in again
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { sendPushNotification } from "@/lib/notifications/push-service";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function getAuthUserId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const { data } = await supabaseAdmin.auth.getUser(token);
    return data.user?.id ?? null;
  }
  try {
    const sb = await createServerClient();
    const {
      data: { user },
    } = await sb.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const userId = await getAuthUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const shiftId = typeof body.shift_id === "string" ? body.shift_id : null;
  const decision =
    body.decision === "confirm" || body.decision === "reject"
      ? (body.decision as "confirm" | "reject")
      : null;

  if (!shiftId || !decision) {
    return NextResponse.json(
      { error: "shift_id and decision (confirm|reject) are required" },
      { status: 400 },
    );
  }

  const { data: shift, error: shiftErr } = await supabaseAdmin
    .from("shifts")
    .select(
      "id, booking_id, personnel_id, status, check_in_selfie_path, check_in_selfie_review_status",
    )
    .eq("id", shiftId)
    .single();

  if (shiftErr || !shift) {
    return NextResponse.json({ error: "Shift not found" }, { status: 404 });
  }

  const { data: booking } = await supabaseAdmin
    .from("bookings")
    .select("id, venue_id, event_name, check_in_method")
    .eq("id", shift.booking_id)
    .single();

  if (!booking?.venue_id) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  const { data: venue } = await supabaseAdmin
    .from("venues")
    .select("id, user_id")
    .eq("id", booking.venue_id)
    .single();

  if (!venue || venue.user_id !== userId) {
    return NextResponse.json(
      { error: "Only the venue owner can review this check-in" },
      { status: 403 },
    );
  }

  if ((booking as { check_in_method?: string }).check_in_method !== "selfie") {
    return NextResponse.json(
      { error: "This booking does not use selfie check-in" },
      { status: 422 },
    );
  }

  if (shift.status !== "checked_in") {
    return NextResponse.json(
      { error: "Guard must be checked in to review the selfie" },
      { status: 422 },
    );
  }

  if (!shift.check_in_selfie_path) {
    return NextResponse.json(
      { error: "No selfie on this check-in" },
      { status: 422 },
    );
  }

  const now = new Date().toISOString();

  if (decision === "confirm") {
    const { error } = await supabaseAdmin
      .from("shifts")
      .update({
        check_in_selfie_review_status: "confirmed",
        check_in_selfie_reviewed_at: now,
        updated_at: now,
      } as never)
      .eq("id", shiftId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      decision: "confirm",
      status: "checked_in",
      check_in_selfie_review_status: "confirmed",
    });
  }

  // Reject → reverse check-in (user choice 2B)
  const { error: revErr } = await supabaseAdmin
    .from("shifts")
    .update({
      status: "accepted",
      actual_start: null,
      check_in_latitude: null,
      check_in_longitude: null,
      check_in_geofence_mode: null,
      check_in_distance_m: null,
      check_in_selfie_review_status: "rejected",
      check_in_selfie_reviewed_at: now,
      // Keep path so venue/guard can see what was rejected; next check-in overwrites.
      updated_at: now,
    } as never)
    .eq("id", shiftId);

  if (revErr) {
    return NextResponse.json({ error: revErr.message }, { status: 500 });
  }

  // Notify the guard they need to check in again.
  if (shift.personnel_id) {
    const { data: personnel } = await supabaseAdmin
      .from("personnel")
      .select("user_id, display_name")
      .eq("id", shift.personnel_id)
      .maybeSingle();

    const guardUserId = personnel?.user_id ?? null;
    if (guardUserId) {
      const title = "Check-in selfie rejected";
      const body = `The venue did not accept your check-in photo for "${booking.event_name}". Take a new selfie at the venue to check in again.`;

      await supabaseAdmin.from("notifications").insert({
        user_id: guardUserId,
        type: "shift",
        title,
        body,
        data: {
          type: "selfie_checkin_rejected",
          shift_id: shiftId,
          booking_id: booking.id,
        },
        is_read: false,
      } as never);

      await sendPushNotification({
        userId: guardUserId,
        type: "shift_reminder",
        title,
        body,
        data: {
          reminder_kind: "selfie_checkin_rejected",
          shift_id: shiftId,
          booking_id: booking.id,
        },
      });
    }
  }

  return NextResponse.json({
    success: true,
    decision: "reject",
    status: "accepted",
    check_in_selfie_review_status: "rejected",
  });
}

/** Signed URL for the venue to view the selfie. */
export async function GET(request: NextRequest) {
  const userId = await getAuthUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const shiftId = request.nextUrl.searchParams.get("shift_id");
  if (!shiftId) {
    return NextResponse.json({ error: "shift_id required" }, { status: 400 });
  }

  const { data: shift } = await supabaseAdmin
    .from("shifts")
    .select("id, booking_id, check_in_selfie_path, check_in_selfie_review_status")
    .eq("id", shiftId)
    .single();

  if (!shift?.check_in_selfie_path) {
    return NextResponse.json({ error: "No selfie" }, { status: 404 });
  }

  const { data: booking } = await supabaseAdmin
    .from("bookings")
    .select("venue_id")
    .eq("id", shift.booking_id)
    .single();

  const { data: venue } = await supabaseAdmin
    .from("venues")
    .select("user_id")
    .eq("id", booking?.venue_id)
    .single();

  if (!venue || venue.user_id !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: signed, error } = await supabaseAdmin.storage
    .from("check-in-selfies")
    .createSignedUrl(shift.check_in_selfie_path, 60 * 30);

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { error: error?.message || "Could not sign URL" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    url: signed.signedUrl,
    review_status: shift.check_in_selfie_review_status,
  });
}
