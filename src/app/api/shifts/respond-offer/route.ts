/**
 * Respond to Shift Offer — Accept or Decline
 *
 * Called when a guard taps Accept or Decline on the Uber-style popup.
 * Race-condition safe: uses atomic UPDATE with status check.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendPushNotification } from "@/lib/notifications/push-service";
import { validateClaimProximity } from "@/lib/shifts/claimProximity";
import { resolvePersonnelByAuthOrProvidedId } from "@/lib/auth/resolvePersonnel";
import {
  ALREADY_ON_BOOKING_MESSAGE,
  SHIFT_TIME_CLASH_MESSAGE,
  findGuardSlotOnBooking,
  findOverlappingLiveShift,
} from "@/lib/shifts/bookingSlotGuard";
import {
  isPersonnelPayoutReady,
  PAYOUT_SETUP_REQUIRED_MESSAGE,
} from "@/lib/shifts/payoutReadiness";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function POST(request: NextRequest) {
  try {
    // --- Authenticate ---
    const authHeader = request.headers.get("authorization");
    const token = authHeader?.replace("Bearer ", "");

    if (!token) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey);
    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    // --- Parse body ---
    const body = await request.json();
    const { shift_offer_id, response, latitude, longitude, personnel_id } = body as {
      shift_offer_id?: string;
      response?: "accepted" | "declined";
      latitude?: number;
      longitude?: number;
      personnel_id?: string;
    };

    if (!shift_offer_id || typeof shift_offer_id !== "string") {
      return NextResponse.json({ error: "shift_offer_id is required" }, { status: 400 });
    }
    if (response !== "accepted" && response !== "declined") {
      return NextResponse.json(
        { error: 'response must be "accepted" or "declined"' },
        { status: 400 }
      );
    }

    // Use service role for atomic operations
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // --- Load the offer ---
    const { data: offer, error: offerErr } = await supabase
      .from("shift_offers")
      .select("*, shifts(id, booking_id, personnel_id, hourly_rate, scheduled_start, scheduled_end, status, role, agency_id, bookings(id, event_name, venue_id, agency_id, self_managed, venues(id, name, user_id)))")
      .eq("id", shift_offer_id)
      .single();

    if (offerErr || !offer) {
      return NextResponse.json({ error: "Shift offer not found" }, { status: 404 });
    }

    // Verify this offer belongs to the requesting user
    const personnel = (await resolvePersonnelByAuthOrProvidedId(
      supabase as any,
      user.id,
      "id, user_id, display_name",
      personnel_id ?? null,
    )) as {
      id: string;
      user_id: string | null;
      display_name: string | null;
    } | null;

    if (!personnel || personnel.id !== offer.personnel_id) {
      return NextResponse.json({ error: "This offer does not belong to you" }, { status: 403 });
    }

    if (response === "accepted") {
      const { data: verificationRow } = await supabase
        .from("verifications")
        .select("status")
        .eq("owner_type", "personnel")
        .eq("owner_id", personnel.id)
        .maybeSingle();
      if (verificationRow && (verificationRow as any).status !== "verified") {
        return NextResponse.json(
          { error: "You must complete verification before accepting shifts." },
          { status: 403 }
        );
      }

      // Venue board shifts are paid by Shield → require a working payout account.
      // Agency self-managed shifts are paid via the agency's payroll, so exempt.
      const offerBooking = (offer as any).shifts?.bookings;
      const isSelfManaged = offerBooking?.self_managed === true;
      if (!isSelfManaged) {
        const payoutReady = await isPersonnelPayoutReady(
          supabase as any,
          personnel.user_id,
        );
        if (!payoutReady) {
          return NextResponse.json(
            { error: PAYOUT_SETUP_REQUIRED_MESSAGE, code: "payout_setup_required" },
            { status: 403 },
          );
        }
      }
    }

    // Check offer hasn't expired or already been responded to
    if (offer.status !== "pending") {
      return NextResponse.json(
        { error: `This offer has already been ${offer.status}.` },
        { status: 409 }
      );
    }

    const now = new Date();
    if (new Date(offer.expires_at) < now) {
      // Mark as expired
      await supabase
        .from("shift_offers")
        .update({ status: "expired", responded_at: now.toISOString() })
        .eq("id", shift_offer_id);

      return NextResponse.json(
        { error: "This offer has expired." },
        { status: 410 }
      );
    }

    // --- Handle DECLINE ---
    if (response === "declined") {
      await supabase
        .from("shift_offers")
        .update({ status: "declined", responded_at: now.toISOString() })
        .eq("id", shift_offer_id);

      return NextResponse.json({
        success: true,
        message: "Offer declined.",
        shift_offer_id,
      });
    }

    // --- Handle ACCEPT ---
    const shift = (offer as any).shifts;
    if (!shift) {
      return NextResponse.json({ error: "Associated shift not found" }, { status: 404 });
    }

    const heldSlotId = await findGuardSlotOnBooking(
      supabase as any,
      shift.booking_id,
      personnel.id,
      shift.scheduled_start,
    );
    if (heldSlotId) {
      await supabase
        .from("shift_offers")
        .update({ status: "expired", responded_at: now.toISOString() })
        .eq("id", shift_offer_id);

      return NextResponse.json(
        {
          error: ALREADY_ON_BOOKING_MESSAGE,
          code: "already_on_booking",
          shift_id: heldSlotId,
        },
        { status: 409 },
      );
    }

    const clashId = await findOverlappingLiveShift(
      supabase as any,
      personnel.id,
      shift.scheduled_start,
      shift.scheduled_end,
      shift.id,
    );
    if (clashId) {
      await supabase
        .from("shift_offers")
        .update({ status: "expired", responded_at: now.toISOString() })
        .eq("id", shift_offer_id);

      return NextResponse.json(
        {
          error: SHIFT_TIME_CLASH_MESSAGE,
          code: "shift_time_clash",
          shift_id: clashId,
        },
        { status: 409 },
      );
    }

    const proximity = await validateClaimProximity({
      supabase: supabase as any,
      bookingId: shift.booking_id,
      personnelId: personnel.id,
      guardLatitude: latitude != null ? Number(latitude) : null,
      guardLongitude: longitude != null ? Number(longitude) : null,
    });
    if (!proximity.ok) {
      return NextResponse.json(
        {
          error: proximity.error,
          distance_meters: proximity.distance_meters ?? null,
          max_distance_meters: proximity.max_distance_meters ?? null,
          location_restricted: true,
        },
        { status: 422 },
      );
    }

    // Atomic: claim the shift only if it's still unassigned (or pending)
    // This handles the race condition where two guards accept at the same time
    const { data: updatedShift, error: claimErr } = await supabase
      .from("shifts")
      .update({
        personnel_id: personnel.id,
        status: "accepted",
        accepted_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq("id", shift.id)
      .eq("status", "pending")
      .is("personnel_id", null)
      .select("id")
      .single();

    if (claimErr || !updatedShift) {
      // Another guard beat them — mark this offer as expired
      await supabase
        .from("shift_offers")
        .update({ status: "expired", responded_at: now.toISOString() })
        .eq("id", shift_offer_id);

      return NextResponse.json(
        { error: "This shift has already been claimed by another guard." },
        { status: 409 }
      );
    }

    // Mark this offer as accepted
    await supabase
      .from("shift_offers")
      .update({ status: "accepted", responded_at: now.toISOString() })
      .eq("id", shift_offer_id);

    // Expire all other pending offers for this shift
    await supabase
      .from("shift_offers")
      .update({ status: "expired", responded_at: now.toISOString() })
      .eq("shift_id", shift.id)
      .eq("status", "pending")
      .neq("id", shift_offer_id);

    // --- Notify the venue owner ---
    const venue = shift.bookings?.venues;
    const venueOwnerId = venue?.user_id;
    const venueName = venue?.name ?? offer.venue_name ?? "the venue";
    const guardName = personnel.display_name ?? "A guard";

    if (venueOwnerId) {
      try {
        await sendPushNotification({
          userId: venueOwnerId,
          type: "booking_confirmed",
          title: "✅ Shift Claimed!",
          body: `${guardName} accepted the shift at ${venueName}.`,
          data: {
            type: "shift_claimed",
            shift_id: shift.id,
            booking_id: shift.booking_id,
            guard_name: guardName,
          },
        });
      } catch {
        // Non-blocking
      }

      await supabase.from("notifications").insert({
        user_id: venueOwnerId,
        type: "shift" as const,
        title: "✅ Shift Claimed!",
        body: `${guardName} accepted the shift at ${venueName}.`,
        data: {
          type: "shift_claimed",
          shift_id: shift.id,
          booking_id: shift.booking_id,
          guard_name: guardName,
        },
        is_read: false,
      });
    }

    // --- Notify the responsible agency (cover accepted is their headline event) ---
    try {
      const agencyId: string | null =
        (shift as any).agency_id ?? shift.bookings?.agency_id ?? null;
      if (agencyId) {
        const { data: agency } = await supabase
          .from("agencies")
          .select("user_id")
          .eq("id", agencyId)
          .maybeSingle();
        const agencyUserId = (agency as { user_id?: string } | null)?.user_id ?? null;
        if (agencyUserId && agencyUserId !== venueOwnerId) {
          const title = "✅ Cover secured";
          const body = `${guardName} accepted the shift on "${shift.bookings?.event_name ?? venueName}".`;
          await sendPushNotification({
            userId: agencyUserId,
            type: "booking_confirmed",
            title,
            body,
            data: {
              type: "cover_claimed",
              shift_id: shift.id,
              booking_id: shift.booking_id,
              guard_name: guardName,
            },
          });
          await supabase.from("notifications").insert({
            user_id: agencyUserId,
            type: "shift" as const,
            title,
            body,
            data: {
              type: "cover_claimed",
              shift_id: shift.id,
              booking_id: shift.booking_id,
              guard_name: guardName,
            },
            is_read: false,
          });
        }
      }
    } catch (agencyNotifyErr) {
      console.error("[RESPOND-OFFER] Agency notification failed:", agencyNotifyErr);
    }

    return NextResponse.json({
      success: true,
      message: `You've been assigned to ${venueName}!`,
      shift_offer_id,
      shift_id: shift.id,
      guard_name: guardName,
      distance_meters: proximity.distance_meters,
      max_distance_meters: proximity.max_distance_meters,
    });
  } catch (error) {
    console.error("[RESPOND-OFFER] Error:", error);
    return NextResponse.json(
      { error: "Failed to process offer response" },
      { status: 500 }
    );
  }
}
