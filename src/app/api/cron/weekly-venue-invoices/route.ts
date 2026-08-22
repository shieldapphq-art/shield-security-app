/**
 * Weekly Venue Invoicing (invoice + Direct Debit rail)
 *
 * For venues on the 'invoice_dd' billing method, groups the past week's confirmed
 * shifts into a single platform invoice on the venue's terms (NET-7 by default)
 * and emails it. This RAISES and SENDS the invoice only — it does not collect.
 *
 * Collection is deferred to the due date and handled by the daily
 * /api/cron/collect-due-invoices job, so the venue actually gets the credit
 * terms they were promised. Guard payouts for invoiced shifts are released by the
 * weekly payout batch only after the invoice is paid (Bacs cleared).
 *
 * Gated behind INVOICE_DD_ENABLED so the rail can ship dark and be switched on
 * once the Terms of Business (Invoicing Authority) and Stripe Bacs are approved.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireCronAuth } from "@/lib/auth/cronAuth";
import {
  generateInvoiceForVenue,
  sendInvoiceEmail,
} from "@/lib/invoices/platformInvoices";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

function isEnabled(): boolean {
  return process.env.INVOICE_DD_ENABLED === "true";
}

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request);
  if (denied) return denied;

  if (!isEnabled()) {
    return NextResponse.json({
      success: true,
      disabled: true,
      note: "INVOICE_DD_ENABLED is not set to 'true'.",
    });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const nowIso = new Date().toISOString();

    // Raise + send this week's invoices for invoice_dd venues. Collection is
    // deferred to the due date by /api/cron/collect-due-invoices.
    const { data: venues } = await supabase
      .from("venues")
      .select("id, user_id, name, invoice_terms_days, dd_mandate_status, stripe_customer_id, billing_method")
      .eq("billing_method", "invoice_dd")
      .limit(500);

    let invoicesCreated = 0;

    for (const venue of (venues as { id: string }[]) ?? []) {
      // Raise a single invoice for this venue's confirmed, un-invoiced shifts.
      const invoice = await generateInvoiceForVenue(supabase, venue.id, {
        status: "sent",
      });
      if (!invoice) continue;
      invoicesCreated++;

      // Email the invoice to the venue (and notify in-app). This starts the
      // NET-x clock; the Direct Debit is pulled on the due date, not now.
      await sendInvoiceEmail(supabase, invoice.id);
    }

    return NextResponse.json({
      success: true,
      invoices_created: invoicesCreated,
      timestamp: nowIso,
    });
  } catch (error: unknown) {
    console.error("[WEEKLY-INVOICES] Error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
