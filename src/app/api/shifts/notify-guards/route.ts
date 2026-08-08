/**
 * Notify Guards — Smart Matching API
 *
 * Called after a venue creates a booking with unassigned shifts.
 * Core logic: @/lib/notifications/notify-guards
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  notifyGuardsForBooking,
  DEFAULT_SEARCH_RADIUS_MILES,
} from "@/lib/notifications/notify-guards";
import { userOwnsBookingId } from "@/lib/booking/ownership";
import { withRateLimit } from "@/lib/ratelimit/limiter";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

async function getAuthUserId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const admin = createClient(supabaseUrl, supabaseServiceKey);
    const { data } = await admin.auth.getUser(token);
    return data.user?.id ?? null;
  }
  try {
    const { createClient: createServerClient } = await import("@/lib/supabase/server");
    const sb = await createServerClient();
    const {
      data: { session },
    } = await sb.auth.getSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

/** What a booking's owner can see about a broadcast that has already gone out. */
type BroadcastStatus = {
  last_sent_at: string | null;
  guards_notified: number;
  pending: number;
  expires_at: string | null;
};

/**
 * Report whether guards have already been notified for one or more bookings.
 *
 * `shift_offers` is invisible to agencies under RLS (guards only see their own
 * offers), so the owner has no way to tell a broadcast already went out. Without
 * this the same gap gets broadcast repeatedly and guards get spammed.
 */
export async function GET(request: NextRequest) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const param =
      request.nextUrl.searchParams.get("booking_ids") ??
      request.nextUrl.searchParams.get("booking_id") ??
      "";
    const requested = Array.from(new Set(param.split(",").map((s) => s.trim()).filter(Boolean))).slice(0, 50);

    if (requested.length === 0) {
      return NextResponse.json({ error: "booking_id is required" }, { status: 400 });
    }

    const admin = createClient(supabaseUrl, supabaseServiceKey);

    const ownership = await Promise.all(
      requested.map(async (id) => ((await userOwnsBookingId(admin, userId, id)) ? id : null)),
    );
    const owned = ownership.filter((id): id is string => id !== null);
    const statuses: Record<string, BroadcastStatus> = {};
    if (owned.length === 0) return NextResponse.json({ statuses });

    const { data: shifts } = await admin
      .from("shifts")
      .select("id, booking_id")
      .in("booking_id", owned);

    const bookingByShift = new Map<string, string>();
    for (const s of (shifts as { id: string; booking_id: string | null }[] | null) ?? []) {
      if (s.booking_id) bookingByShift.set(s.id, s.booking_id);
    }
    if (bookingByShift.size === 0) return NextResponse.json({ statuses });

    const { data: offers } = await admin
      .from("shift_offers")
      .select("shift_id, status, created_at, expires_at")
      .in("shift_id", Array.from(bookingByShift.keys()));

    for (const offer of (offers as
      | { shift_id: string; status: string; created_at: string | null; expires_at: string | null }[]
      | null) ?? []) {
      const bookingId = bookingByShift.get(offer.shift_id);
      if (!bookingId) continue;

      const current = statuses[bookingId] ?? {
        last_sent_at: null,
        guards_notified: 0,
        pending: 0,
        expires_at: null,
      };

      current.guards_notified += 1;
      if (offer.status === "pending") current.pending += 1;
      if (offer.created_at && (!current.last_sent_at || offer.created_at > current.last_sent_at)) {
        current.last_sent_at = offer.created_at;
      }
      if (offer.expires_at && (!current.expires_at || offer.expires_at > current.expires_at)) {
        current.expires_at = offer.expires_at;
      }

      statuses[bookingId] = current;
    }

    return NextResponse.json({ statuses });
  } catch (error: unknown) {
    console.error("[NOTIFY-GUARDS] Status error:", error);
    return NextResponse.json({ error: "Failed to load broadcast status" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await request.json();
    const { booking_id, radius_miles } = body as {
      booking_id?: string;
      radius_miles?: number;
    };

    if (!booking_id || typeof booking_id !== "string") {
      return NextResponse.json({ error: "booking_id is required" }, { status: 400 });
    }

    // This fans out push notifications to every matching guard and writes offer
    // rows, all under the service-role key. Without an ownership check any
    // signed-in account could blast guards on someone else's booking.
    const admin = createClient(supabaseUrl, supabaseServiceKey);
    if (!(await userOwnsBookingId(admin, userId, booking_id))) {
      // 404 rather than 403 so the response cannot be used to discover which
      // booking ids exist.
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    // Guards get a push per notified shift, so repeated calls are spam even
    // from a legitimate owner.
    const limited = await withRateLimit(request, "messaging", userId);
    if (!limited.success && limited.response) return limited.response;

    const searchRadiusMiles = radius_miles ?? DEFAULT_SEARCH_RADIUS_MILES;

    const result = await notifyGuardsForBooking(booking_id, searchRadiusMiles);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    console.error("[NOTIFY-GUARDS] Error:", error);
    const message = error instanceof Error ? error.message : "Failed to notify guards";
    const isNotFound =
      /not found/i.test(message) || /Venue not found/i.test(message);
    return NextResponse.json(
      { error: message },
      { status: isNotFound ? 404 : 500 }
    );
  }
}
