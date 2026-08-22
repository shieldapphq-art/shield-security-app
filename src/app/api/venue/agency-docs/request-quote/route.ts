/**
 * Venue asks an agency for a quote (typically before a job). Creates a draft
 * agency_quotes row linked to the venue, pre-filled with the venue as the
 * client, and notifies the agency. The agency prices and sends it from their
 * Quote Builder.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  adminClient,
  nextAgencyQuoteNumber,
  notifyAgencyOwner,
  resolveVenue,
} from "@/lib/agency/venueAgencyDocs.server";

export async function POST(request: NextRequest) {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const agencyId: string | undefined = body.agencyId;
  const bookingId: string | null = body.bookingId ?? null;
  const eventName: string = (body.eventName ?? "").trim();
  const eventDate: string | null = body.eventDate || null;
  const eventLocation: string = (body.eventLocation ?? "").trim();
  const notes: string = (body.notes ?? "").trim();

  if (!agencyId) {
    return NextResponse.json({ error: "Missing agencyId" }, { status: 400 });
  }

  const admin = adminClient();
  const venue = await resolveVenue(admin, user.id);
  if (!venue) return NextResponse.json({ error: "No venue profile" }, { status: 403 });

  const { data: agency } = await admin
    .from("agencies")
    .select("id")
    .eq("id", agencyId)
    .maybeSingle();
  if (!agency) return NextResponse.json({ error: "Agency not found" }, { status: 404 });

  // Optional booking must belong to this venue.
  if (bookingId) {
    const { data: booking } = await admin
      .from("bookings")
      .select("id, venue_id")
      .eq("id", bookingId)
      .maybeSingle();
    if (!booking || (booking as any).venue_id !== venue.id) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }
  }

  const quoteNumber = await nextAgencyQuoteNumber(admin, agencyId);

  const { data: inserted, error } = await admin
    .from("agency_quotes")
    .insert({
      agency_id: agencyId,
      venue_id: venue.id,
      booking_id: bookingId,
      quote_number: quoteNumber,
      client_name: venue.name,
      client_email: venue.email ?? "",
      client_reference: "",
      client_address: "",
      event_name: eventName,
      event_date: eventDate,
      event_location: eventLocation,
      line_items: [],
      notes: "",
      status: "draft",
      requested_by_venue: true,
      request_notes: notes || null,
    })
    .select("id, quote_number")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await notifyAgencyOwner(
    admin,
    agencyId,
    "Quote requested",
    `${venue.name} requested a quote${eventName ? ` for "${eventName}"` : ""}.`,
    { quote_id: inserted.id, venue_id: venue.id, booking_id: bookingId },
  );

  return NextResponse.json({ quote: inserted });
}
