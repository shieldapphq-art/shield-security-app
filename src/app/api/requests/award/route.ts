import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { sendPushNotification } from "@/lib/notifications/push-service";

async function resolveVenueId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<{ id: string; name: string | null; city: string | null; address_line1: string | null } | null> {
  const { data: byAuth } = await supabase
    .from("venues")
    .select("id, name, city, address_line1")
    .eq("user_id", userId)
    .maybeSingle();
  if (byAuth) return byAuth;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .or(`user_id.eq.${userId},id.eq.${userId}`)
    .maybeSingle();
  if (!profile?.id) return null;

  const { data: byProfile } = await supabase
    .from("venues")
    .select("id, name, city, address_line1")
    .eq("user_id", profile.id)
    .maybeSingle();
  return byProfile;
}

function toIso(date: string, time: string): string {
  return new Date(`${date}T${time.length === 5 ? `${time}:00` : time}`).toISOString();
}

/** Build London-local ISO timestamps for shift rows. */
function scheduledRange(eventDate: string, startTime: string, endTime: string) {
  const start = toIso(eventDate, startTime);
  let end = toIso(eventDate, endTime);
  if (new Date(end) <= new Date(start)) {
    end = new Date(new Date(end).getTime() + 24 * 3600 * 1000).toISOString();
  }
  const hours = Math.max(
    1,
    (new Date(end).getTime() - new Date(start).getTime()) / 3_600_000,
  );
  return { scheduledStart: start, scheduledEnd: end, hours };
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { request_id, bid_id } = body;

    if (!request_id || !bid_id) {
      return NextResponse.json(
        { error: "Missing required fields: request_id, bid_id" },
        { status: 400 },
      );
    }

    const venue = await resolveVenueId(supabase, user.id);
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 403 });
    }

    const { data: securityRequest } = await supabase
      .from("security_requests")
      .select(
        "id, venue_id, title, description, event_date, start_time, end_time, staff_requirements, status",
      )
      .eq("id", request_id)
      .eq("venue_id", venue.id)
      .single();

    if (!securityRequest) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }

    if (securityRequest.status !== "open" && securityRequest.status !== "reviewing") {
      return NextResponse.json({ error: "Request is no longer open" }, { status: 400 });
    }

    const { data: bid } = await supabase
      .from("request_bids")
      .select("id, agency_id, status, proposed_rate, cover_letter, estimated_staff")
      .eq("id", bid_id)
      .eq("request_id", request_id)
      .single();

    if (!bid) {
      return NextResponse.json({ error: "Bid not found" }, { status: 404 });
    }

    if (bid.status !== "pending") {
      return NextResponse.json({ error: "Bid is no longer pending" }, { status: 400 });
    }

    const admin = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    const { error: updateRequestError } = await admin
      .from("security_requests")
      .update({
        status: "awarded",
        awarded_agency_id: bid.agency_id,
      })
      .eq("id", request_id);

    if (updateRequestError) {
      return NextResponse.json({ error: updateRequestError.message }, { status: 500 });
    }

    await admin.from("request_bids").update({ status: "accepted" }).eq("id", bid_id);
    await admin
      .from("request_bids")
      .update({ status: "declined" })
      .eq("request_id", request_id)
      .eq("status", "pending")
      .neq("id", bid_id);

    const eventDate = securityRequest.event_date;
    const startTime = String(securityRequest.start_time).slice(0, 5);
    const endTime = String(securityRequest.end_time).slice(0, 5);
    const { scheduledStart, scheduledEnd, hours } = scheduledRange(
      eventDate,
      startTime,
      endTime,
    );

    const ratePence = Number(bid.proposed_rate) || 0;
    const ratePounds = ratePence / 100;

    type StaffReq = { role?: string; quantity?: number; count?: number };
    let staffReqs: StaffReq[] = [];
    if (Array.isArray(securityRequest.staff_requirements)) {
      staffReqs = securityRequest.staff_requirements as StaffReq[];
    } else if (
      securityRequest.staff_requirements &&
      typeof securityRequest.staff_requirements === "object"
    ) {
      staffReqs = Object.entries(
        securityRequest.staff_requirements as Record<string, number>,
      ).map(([role, qty]) => ({ role, quantity: Number(qty) || 1 }));
    }
    if (staffReqs.length === 0) staffReqs = [{ role: "Security Guard", quantity: 1 }];

    const staffForBooking = staffReqs.map((r) => ({
      role: r.role || "Security Guard",
      count: Number(r.quantity ?? r.count) || 1,
      rate_pence: ratePence,
    }));

    const totalSlots = staffForBooking.reduce((n, r) => n + r.count, 0);
    // bookings.estimated_total is pounds (DECIMAL), same as scheduled-booking
    const estimatedTotal = Math.round(totalSlots * hours * ratePounds * 100) / 100;

    const { data: booking, error: bookingError } = await admin
      .from("bookings")
      .insert({
        venue_id: venue.id,
        agency_id: bid.agency_id,
        self_managed: true,
        event_name: securityRequest.title,
        event_date: eventDate,
        start_time: startTime,
        end_time: endTime,
        brief_notes:
          securityRequest.description ||
          `Awarded from agency opportunity. ${bid.cover_letter ? `Agency note: ${bid.cover_letter}` : ""}`.trim(),
        staff_requirements: staffForBooking,
        site_label: venue.name,
        site_address_text: [venue.address_line1, venue.city].filter(Boolean).join(", ") || null,
        status: "confirmed",
        payment_status: "unpaid",
        estimated_total: estimatedTotal,
      })
      .select("id")
      .single();

    if (bookingError || !booking) {
      console.error("Create booking on award:", bookingError);
      // Roll back award so venue can retry
      await admin
        .from("security_requests")
        .update({ status: "open", awarded_agency_id: null })
        .eq("id", request_id);
      await admin
        .from("request_bids")
        .update({ status: "pending" })
        .eq("request_id", request_id)
        .in("status", ["accepted", "declined"]);
      return NextResponse.json(
        { error: bookingError?.message || "Could not create booking for the award" },
        { status: 500 },
      );
    }

    const shiftRows: Array<{
      booking_id: string;
      agency_id: string;
      personnel_id: null;
      role: string;
      hourly_rate: number;
      scheduled_start: string;
      scheduled_end: string;
      status: "pending";
    }> = [];

    for (const req of staffForBooking) {
      for (let i = 0; i < req.count; i++) {
        shiftRows.push({
          booking_id: booking.id,
          agency_id: bid.agency_id,
          personnel_id: null,
          role: req.role,
          hourly_rate: ratePounds,
          scheduled_start: scheduledStart,
          scheduled_end: scheduledEnd,
          status: "pending",
        });
      }
    }

    const { error: shiftErr } = await admin.from("shifts").insert(shiftRows);
    if (shiftErr) {
      console.error("Create shifts on award:", shiftErr);
      await admin.from("bookings").delete().eq("id", booking.id);
      await admin
        .from("security_requests")
        .update({ status: "open", awarded_agency_id: null })
        .eq("id", request_id);
      await admin
        .from("request_bids")
        .update({ status: "pending" })
        .eq("request_id", request_id)
        .in("status", ["accepted", "declined"]);
      return NextResponse.json(
        { error: "Could not create shifts for the awarded booking" },
        { status: 500 },
      );
    }

    // Notify winner + losers
    try {
      const { data: winner } = await admin
        .from("agencies")
        .select("user_id")
        .eq("id", bid.agency_id)
        .maybeSingle();
      if (winner?.user_id) {
        await sendPushNotification({
          userId: winner.user_id,
          type: "request_awarded",
          title: "You won the opportunity",
          body: `${venue.name ?? "A venue"} awarded you: ${securityRequest.title}`,
          data: {
            type: "request_awarded",
            request_id,
            bid_id,
            booking_id: booking.id,
            path: `/d/agency/bookings/${booking.id}`,
          },
        });
      }

      const { data: losers } = await admin
        .from("request_bids")
        .select("agency_id, agencies(user_id)")
        .eq("request_id", request_id)
        .eq("status", "declined");
      for (const row of losers ?? []) {
        const uid = (row.agencies as { user_id?: string } | null)?.user_id;
        if (!uid) continue;
        await sendPushNotification({
          userId: uid,
          type: "request_not_selected",
          title: "Opportunity update",
          body: `${venue.name ?? "A venue"} chose another agency for ${securityRequest.title}`,
          data: { type: "request_not_selected", request_id, path: "/d/agency/requests" },
        });
      }
    } catch (pushErr) {
      console.error("Award push notification error:", pushErr);
    }

    return NextResponse.json({
      awarded: true,
      request_id,
      bid_id,
      agency_id: bid.agency_id,
      booking_id: booking.id,
    });
  } catch (err) {
    console.error("Award request:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
