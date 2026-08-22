/**
 * Venue-facing list of agency quotes & invoices linked to the venue, plus the
 * agencies the venue can request documents from. Read-only.
 */
import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { adminClient, resolveVenue } from "@/lib/agency/venueAgencyDocs.server";

export async function GET() {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = adminClient();
  const venue = await resolveVenue(admin, user.id);
  if (!venue) return NextResponse.json({ quotes: [], invoices: [], agencies: [] });

  const [{ data: quotes }, { data: invoices }, { data: agencies }] = await Promise.all([
    admin
      .from("agency_quotes")
      .select("id, quote_number, status, event_name, event_date, line_items, created_at, agency_id, requested_by_venue, agencies:agency_id(name)")
      .eq("venue_id", venue.id)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("agency_invoices")
      .select("id, invoice_number, status, total, subtotal, vat, issue_date, due_date, line_items, created_at, agency_id, source, requested_by_venue, agencies:agency_id(name)")
      .eq("venue_id", venue.id)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("agencies")
      .select("id, name")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(200),
  ]);

  const agencyName = (row: any): string => {
    const a = Array.isArray(row.agencies) ? row.agencies[0] : row.agencies;
    return (a && typeof a === "object" && "name" in a ? (a.name as string) : "") || "Agency";
  };

  const quoteRows = (quotes ?? []).map((q: any) => ({
    id: q.id,
    number: q.quote_number,
    status: q.status,
    eventName: q.event_name ?? "",
    eventDate: q.event_date ?? null,
    total: (q.line_items ?? []).reduce(
      (s: number, i: any) =>
        s + (Number(i.quantity) || 0) * (Number(i.hours) || 0) * (Number(i.rate) || 0),
      0,
    ),
    agencyName: agencyName(q),
    requestedByVenue: q.requested_by_venue ?? false,
    createdAt: q.created_at,
  }));

  const invoiceRows = (invoices ?? []).map((i: any) => ({
    id: i.id,
    number: i.invoice_number,
    status: i.status,
    total: Number(i.total) || 0,
    dueDate: i.due_date ?? null,
    issueDate: i.issue_date ?? null,
    agencyName: agencyName(i),
    requestedByVenue: i.requested_by_venue ?? false,
    createdAt: i.created_at,
  }));

  return NextResponse.json({
    venueName: venue.name,
    quotes: quoteRows,
    invoices: invoiceRows,
    agencies: (agencies ?? []).map((a: any) => ({ id: a.id, name: a.name })),
  });
}
