/**
 * Venue asks an agency to invoice a booking (after the work is done). Builds a
 * draft agency_invoices row from the booking's completed shifts, linked to the
 * venue, and notifies the agency. If no completed shifts exist yet, a blank
 * draft is created for the agency to fill in. The platform does not collect
 * this money.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  adminClient,
  nextAgencyInvoiceNumber,
  notifyAgencyOwner,
  resolveVenue,
} from "@/lib/agency/venueAgencyDocs.server";

const VAT_RATE = 20;

export async function POST(request: NextRequest) {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const agencyId: string | undefined = body.agencyId;
  const bookingId: string | undefined = body.bookingId;
  const notes: string = (body.notes ?? "").trim();

  if (!agencyId || !bookingId) {
    return NextResponse.json({ error: "Missing agencyId or bookingId" }, { status: 400 });
  }

  const admin = adminClient();
  const venue = await resolveVenue(admin, user.id);
  if (!venue) return NextResponse.json({ error: "No venue profile" }, { status: 403 });

  const { data: booking } = await admin
    .from("bookings")
    .select("id, venue_id, event_name")
    .eq("id", bookingId)
    .maybeSingle();
  if (!booking || (booking as any).venue_id !== venue.id) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  const { data: agency } = await admin
    .from("agencies")
    .select("id")
    .eq("id", agencyId)
    .maybeSingle();
  if (!agency) return NextResponse.json({ error: "Agency not found" }, { status: 404 });

  const { data: shifts } = await admin
    .from("shifts")
    .select(
      "id, hours_worked, hourly_rate, scheduled_start, actual_start, status, personnel:personnel_id(display_name)",
    )
    .eq("booking_id", bookingId)
    .eq("status", "checked_out");

  const lineItems = (shifts ?? [])
    .map((row: any, idx: number) => {
      const start = row.actual_start || row.scheduled_start;
      return {
        id: String(idx),
        description: "Security services",
        date: start ? String(start).split("T")[0] : "",
        staffName: row.personnel?.display_name || "Security staff",
        hours: Number(row.hours_worked) || 0,
        rate: Number(row.hourly_rate) || 0,
        shiftId: row.id,
      };
    })
    .filter((li: any) => li.hours > 0);

  const subtotal = lineItems.reduce((s: number, li: any) => s + li.hours * li.rate, 0);
  const vat = subtotal * (VAT_RATE / 100);
  const invoiceNumber = await nextAgencyInvoiceNumber(admin, agencyId);
  const today = new Date().toISOString().split("T")[0];
  const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

  const { data: inserted, error } = await admin
    .from("agency_invoices")
    .insert({
      agency_id: agencyId,
      venue_id: venue.id,
      booking_id: bookingId,
      invoice_number: invoiceNumber,
      client_name: venue.name,
      client_email: venue.email ?? "",
      client_address: "",
      client_reference: "",
      line_items: lineItems,
      subtotal,
      vat_rate: VAT_RATE,
      vat,
      total: subtotal + vat,
      status: "draft",
      source: lineItems.length > 0 ? "shifts" : "manual",
      issue_date: today,
      due_date: dueDate,
      notes: (booking as any).event_name ? `Event: ${(booking as any).event_name}` : null,
      requested_by_venue: true,
      request_notes: notes || null,
    })
    .select("id, invoice_number")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await notifyAgencyOwner(
    admin,
    agencyId,
    "Invoice requested",
    `${venue.name} requested an invoice${(booking as any).event_name ? ` for "${(booking as any).event_name}"` : ""}.`,
    { invoice_id: inserted.id, venue_id: venue.id, booking_id: bookingId },
  );

  return NextResponse.json({ invoice: inserted });
}
