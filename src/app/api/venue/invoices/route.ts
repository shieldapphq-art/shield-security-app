/**
 * Venue-facing invoice list. Returns the authenticated venue's platform
 * invoices (invoice + Direct Debit rail) so they can see what's been billed,
 * what's outstanding, and download a copy.
 */

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { invoiceDisplayNumber } from "@/lib/invoices/platformInvoices";

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function GET() {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: venue } = await admin
    .from("venues")
    .select("id, name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!venue) return NextResponse.json({ invoices: [] });

  const { data: invoices } = await admin
    .from("platform_invoices")
    .select(
      "id, subtotal, total, status, due_date, sent_at, paid_at, created_at, line_items",
    )
    .eq("venue_id", (venue as any).id)
    .order("created_at", { ascending: false })
    .limit(100);

  const rows = ((invoices as any[]) ?? []).map((i) => ({
    id: i.id,
    number: invoiceDisplayNumber(i),
    total: i.total ?? 0,
    status: i.status,
    due_date: i.due_date,
    created_at: i.created_at,
    line_items: i.line_items ?? [],
  }));

  return NextResponse.json({ venueName: (venue as any).name, invoices: rows });
}
