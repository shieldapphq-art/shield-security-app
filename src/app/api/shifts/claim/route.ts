import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { validateClaimProximity } from "@/lib/shifts/claimProximity";
import { resolvePersonnelByAuthOrProvidedId } from "@/lib/auth/resolvePersonnel";
import { isClaimableOnMarketplace } from "@/lib/shifts/marketplace";
import {
  ALREADY_ON_BOOKING_MESSAGE,
  SHIFT_TIME_CLASH_MESSAGE,
  findGuardSlotOnBooking,
  findOverlappingLiveShift,
} from "@/lib/shifts/bookingSlotGuard";
import { withRateLimit } from "@/lib/ratelimit/limiter";
import { devDebug } from "@/lib/api/debugPayload";
import { sendPushNotification } from "@/lib/notifications/push-service";
import {
  isPersonnelPayoutReady,
  PAYOUT_SETUP_REQUIRED_MESSAGE,
} from "@/lib/shifts/payoutReadiness";
import { assertAccountApproved } from "@/lib/auth/requireAdmin";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function POST(request: NextRequest) {
  try {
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

    // Claiming races other guards for the same shift, so it is worth scripting.
    // Cap it per user before any lookup work happens.
    const limited = await withRateLimit(request, "booking", user.id);
    if (!limited.success && limited.response) return limited.response;

    const body = await request.json();
    const { shift_id, latitude, longitude, personnel_id } = body as {
      shift_id?: string;
      latitude?: number;
      longitude?: number;
      personnel_id?: string;
    };

    if (!shift_id || typeof shift_id !== "string") {
      return NextResponse.json({ error: "shift_id is required" }, { status: 400 });
    }
    if (latitude == null || longitude == null) {
      return NextResponse.json(
        { error: "latitude and longitude are required to claim shifts" },
        { status: 400 },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const personnel = await resolvePersonnelByAuthOrProvidedId(
      supabase as any,
      user.id,
      "id, user_id",
      personnel_id ?? null,
    );
    if (!personnel) {
      // Gather diagnostic state so the mobile app / logs can surface a useful hint.
      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, role")
        .or(`id.eq.${user.id},user_id.eq.${user.id}`)
        .maybeSingle();

      const role = (profileRow as any)?.role ?? null;
      const hint = !profileRow
        ? "No profile row exists for this auth user. Please sign up again or contact support."
        : role && role !== "personnel"
          ? `This account is registered as '${role}'. Only personnel accounts can claim shifts.`
          : "Personnel record could not be created automatically. Please contact support.";

      // Log the resolver state so production failures are diagnosable in
      // Sentry; the response only carries it in dev.
      console.error("[SHIFT-CLAIM] personnel_not_found:", {
        profile_found: !!profileRow,
        profile_role: role,
        resolver_state: (globalThis as any).__lastResolvePersonnelState ?? null,
        insert_error: (globalThis as any).__lastResolvePersonnelError ?? null,
      });

      return NextResponse.json(
        {
          error: hint,
          code: "personnel_not_found",
          debug: devDebug({
            auth_user_id: user.id,
            profile_found: !!profileRow,
            profile_id: (profileRow as any)?.id ?? null,
            profile_role: role,
            provided_personnel_id: personnel_id ?? null,
            resolver_state:
              (globalThis as any).__lastResolvePersonnelState ?? null,
            insert_error: (globalThis as any).__lastResolvePersonnelError ?? null,
            insert_error_fallback:
              (globalThis as any).__lastResolvePersonnelError2 ?? null,
          }),
        },
        { status: 404 },
      );
    }

    const reviewBlock = await assertAccountApproved("personnel", personnel.id);
    if (reviewBlock) {
      return NextResponse.json(reviewBlock, { status: 403 });
    }

    // Verification lookup and shift lookup are independent — fire in parallel
    // to shave one round-trip off the hot path.
    const [verifRes, shiftRes] = await Promise.all([
      supabase
        .from("verifications")
        .select("status")
        .eq("owner_type", "personnel")
        .eq("owner_id", personnel.id)
        .maybeSingle(),
      supabase
        .from("shifts")
        .select(
          "id, booking_id, personnel_id, status, scheduled_start, scheduled_end, is_urgent, dispatcher_status, cover_search_wave",
        )
        .eq("id", shift_id)
        .single(),
    ]);

    const verificationRow = verifRes.data;
    if (verificationRow && (verificationRow as any).status !== "verified") {
      return NextResponse.json(
        { error: "You must complete verification before accepting shifts." },
        { status: 403 },
      );
    }

    const shift = shiftRes.data;
    if (!shift) {
      return NextResponse.json({ error: "Shift not found" }, { status: 404 });
    }

    const { data: bookingMeta } = await supabase
      .from("bookings")
      .select("status, self_managed, event_name, venue_id, agency_id")
      .eq("id", shift.booking_id)
      .maybeSingle();

    if (
      !isClaimableOnMarketplace(shift as any, {
        bookingStatus: (bookingMeta as { status?: string } | null)?.status,
        selfManaged: !!(bookingMeta as { self_managed?: boolean } | null)?.self_managed,
      })
    ) {
      const urgent = (shift as any).is_urgent && (shift as any).dispatcher_status === "searching";
      return NextResponse.json(
        {
          error: urgent
            ? "This urgent cover slot is no longer available."
            : "This shift is no longer available to claim. It may have started, been cancelled, or already been filled.",
          code: "shift_not_claimable",
        },
        { status: 409 },
      );
    }

    if (shift.status !== "pending" || shift.personnel_id) {
      return NextResponse.json(
        { error: "This shift has already been claimed by another guard." },
        { status: 409 },
      );
    }

    // Self-managed agency roster shifts are assigned directly by the agency and
    // are NOT open for claiming from the public job board.
    if (bookingMeta && (bookingMeta as any).self_managed) {
        return NextResponse.json(
          {
            error:
              "This shift is scheduled directly by an agency and isn't available to claim from the job board.",
            code: "self_managed_shift",
          },
          { status: 403 },
        );
    }

    // Board shifts are paid by Shield, so the guard must be able to receive a
    // payout before they can take one on. Agency self-managed shifts (blocked
    // above) are exempt because the agency pays them through payroll.
    const payoutReady = await isPersonnelPayoutReady(
      supabase as any,
      (personnel as { user_id?: string | null }).user_id ?? null,
    );
    if (!payoutReady) {
      return NextResponse.json(
        { error: PAYOUT_SETUP_REQUIRED_MESSAGE, code: "payout_setup_required" },
        { status: 403 },
      );
    }

    const heldSlotId = await findGuardSlotOnBooking(
      supabase as any,
      shift.booking_id,
      personnel.id,
      shift.scheduled_start,
    );
    if (heldSlotId) {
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
      shift_id,
    );
    if (clashId) {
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
      guardLatitude: Number(latitude),
      guardLongitude: Number(longitude),
    });
    if (!proximity.ok) {
      return NextResponse.json(
        {
          error: proximity.error,
          distance_meters: proximity.distance_meters ?? null,
          max_distance_meters: proximity.max_distance_meters ?? null,
          location_restricted: true,
          // Dev-only: venue_coords would hand the site's exact location to a
          // guard who has not been cleared to attend it.
          debug: devDebug({
            guard_coords: proximity.guard_coords ?? null,
            venue_coords: proximity.venue_coords ?? null,
          }),
        },
        { status: 422 },
      );
    }

    const nowIso = new Date().toISOString();
    const { data: updatedShift, error: claimErr } = await supabase
      .from("shifts")
      .update({
        personnel_id: personnel.id,
        status: "accepted",
        accepted_at: nowIso,
        updated_at: nowIso,
        is_urgent: false,
        dispatcher_status: "none",
        cover_search_wave: 0,
        cover_search_started_at: null,
        cover_search_last_wave_at: null,
      })
      .eq("id", shift_id)
      .eq("status", "pending")
      .is("personnel_id", null)
      .select("id")
      .single();

    // A DB-level error here is NOT a race — it's an unexpected failure (e.g. a
    // trigger raising an exception). Surfacing it as "already claimed" hides
    // real bugs, so distinguish the two cases.
    if (claimErr) {
      console.error("[SHIFT-CLAIM] Update failed:", claimErr.message, "shift:", shift_id);
      return NextResponse.json(
        {
          error: "Couldn't claim this shift due to a server error. Please try again or contact support.",
          code: "claim_update_failed",
          debug: devDebug({ db_error: claimErr.message, db_code: (claimErr as any).code ?? null }),
        },
        { status: 500 },
      );
    }
    if (!updatedShift) {
      // No row matched the pending/unclaimed filter → genuinely taken already.
      return NextResponse.json(
        { error: "This shift has already been claimed by another guard." },
        { status: 409 },
      );
    }

    // Tell whoever posted the job their slot just filled (best-effort — the
    // claim itself already succeeded). Directors live on push for this.
    try {
      const meta = bookingMeta as {
        event_name?: string | null;
        venue_id?: string | null;
        agency_id?: string | null;
      } | null;
      let ownerUserId: string | null = null;
      if (meta?.venue_id) {
        const { data: venue } = await supabase
          .from("venues")
          .select("user_id")
          .eq("id", meta.venue_id)
          .maybeSingle();
        ownerUserId = (venue as { user_id?: string } | null)?.user_id ?? null;
      } else if (meta?.agency_id) {
        const { data: agency } = await supabase
          .from("agencies")
          .select("user_id")
          .eq("id", meta.agency_id)
          .maybeSingle();
        ownerUserId = (agency as { user_id?: string } | null)?.user_id ?? null;
      }

      if (ownerUserId && ownerUserId !== user.id) {
        const { data: guardRow } = await supabase
          .from("personnel")
          .select("display_name")
          .eq("id", personnel.id)
          .maybeSingle();
        const guardName =
          (guardRow as { display_name?: string | null } | null)?.display_name || "A guard";
        const eventName = meta?.event_name || "your job";
        const wasCover =
          (shift as any).is_urgent && (shift as any).dispatcher_status === "searching";
        const title = wasCover ? "Cover secured" : "Shift claimed";
        const bodyText = wasCover
          ? `${guardName} accepted the urgent cover slot for "${eventName}".`
          : `${guardName} claimed a shift on "${eventName}".`;

        await supabase.from("notifications").insert({
          user_id: ownerUserId,
          type: "shift",
          title,
          body: bodyText,
          data: {
            type: wasCover ? "cover_claimed" : "shift_claimed",
            shift_id,
            booking_id: shift.booking_id,
          },
          is_read: false,
        } as never);

        await sendPushNotification({
          userId: ownerUserId,
          type: "shift_reminder",
          title,
          body: bodyText,
          data: { reminder_kind: "shift_claimed", shift_id, booking_id: shift.booking_id },
        });
      }
    } catch (notifyErr) {
      console.error("[SHIFT-CLAIM] owner notification failed:", notifyErr);
    }

    return NextResponse.json({
      success: true,
      message: "Shift claimed successfully",
      shift_id,
      distance_meters: proximity.distance_meters,
      max_distance_meters: proximity.max_distance_meters,
    });
  } catch (error) {
    console.error("[SHIFT-CLAIM] Error:", error);
    return NextResponse.json({ error: "Failed to claim shift" }, { status: 500 });
  }
}
