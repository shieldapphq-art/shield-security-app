/**
 * Server-side helpers for venue -> agency quote/invoice requests.
 *
 * Venues can ask an agency for a quote (before a job) or an invoice (after
 * work). These requests create draft rows on the agency's own agency_quotes /
 * agency_invoices, linked back to the venue (and optionally a booking). The
 * agency finishes and sends them in their existing Quote Builder / Invoice
 * Generator. The platform does not collect this money.
 *
 * All access here uses the service-role client and manually scopes to the
 * authenticated venue, mirroring src/app/api/venue/invoices/route.ts.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function adminClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export type VenueRow = { id: string; name: string; email: string | null };

/** Resolve the venue owned by the given auth user, or null. */
export async function resolveVenue(
  admin: SupabaseClient,
  userId: string,
): Promise<VenueRow | null> {
  const { data } = await admin
    .from("venues")
    .select("id, name, email")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as VenueRow | null) ?? null;
}

/** Next Q-### for an agency, continuing from the highest existing number. */
export async function nextAgencyQuoteNumber(
  admin: SupabaseClient,
  agencyId: string,
): Promise<string> {
  const { data } = await admin
    .from("agency_quotes")
    .select("quote_number")
    .eq("agency_id", agencyId);
  const highest = (data ?? []).reduce((max: number, row: { quote_number: string }) => {
    const m = /^Q-(\d+)$/.exec(row.quote_number ?? "");
    if (!m) return max;
    const n = Number(m[1]);
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 0);
  return `Q-${String(highest + 1).padStart(3, "0")}`;
}

/** Next INV-YYYY-### for an agency in the current year. */
export async function nextAgencyInvoiceNumber(
  admin: SupabaseClient,
  agencyId: string,
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const { data } = await admin
    .from("agency_invoices")
    .select("invoice_number")
    .eq("agency_id", agencyId);
  const highest = (data ?? []).reduce((max: number, row: { invoice_number: string }) => {
    const num = row.invoice_number ?? "";
    if (!num.startsWith(prefix)) return max;
    const n = Number(num.slice(prefix.length));
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

/** Notify the agency's owner user that a venue is waiting on a document. */
export async function notifyAgencyOwner(
  admin: SupabaseClient,
  agencyId: string,
  title: string,
  body: string,
  data: Record<string, unknown>,
): Promise<void> {
  const { data: agency } = await admin
    .from("agencies")
    .select("user_id")
    .eq("id", agencyId)
    .maybeSingle();
  const userId = (agency as { user_id?: string } | null)?.user_id;
  if (!userId) return;
  await admin.from("notifications").insert({
    user_id: userId,
    type: "payment",
    title,
    body,
    data,
    is_read: false,
  });
}
