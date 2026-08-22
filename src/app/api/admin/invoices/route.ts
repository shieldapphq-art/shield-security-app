/**
 * Admin invoices console API.
 *
 * One authenticated, admin-gated endpoint that drives the platform-invoices
 * console: raise an invoice for a venue on demand, (re)send it, kick off Direct
 * Debit collection, mark it paid manually, or void it.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/auth/isAdmin";
import {
  generateInvoiceForVenue,
  sendInvoiceEmail,
  collectInvoiceViaDD,
  markInvoicePaid,
  voidInvoice,
} from "@/lib/invoices/platformInvoices";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2026-01-28.clover",
});

async function requireAdmin(): Promise<
  { ok: true } | { ok: false; res: NextResponse }
> {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) {
    return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const { data: profile } = await sb
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (!isAdmin((profile as { role?: string } | null)?.role, user.email)) {
    return { ok: false, res: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { ok: true };
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.res;

  let body: { action?: string; venue_id?: string; invoice_id?: string; send?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, supabaseServiceKey);
  const action = body.action;

  try {
    switch (action) {
      case "generate": {
        if (!body.venue_id)
          return NextResponse.json({ error: "venue_id required" }, { status: 400 });
        // Admin "Generate & send" raises the invoice as sent and emails it.
        const invoice = await generateInvoiceForVenue(admin, body.venue_id, {
          status: body.send === false ? "draft" : "sent",
        });
        if (!invoice) {
          return NextResponse.json(
            { error: "Nothing to invoice — no confirmed, un-invoiced shifts for this venue." },
            { status: 422 },
          );
        }
        // Raise + email only. Collection is deferred to the due date (handled by
        // the daily collect-due-invoices cron), or triggered on demand via the
        // "collect" action below. This preserves the venue's credit terms.
        if (body.send !== false) {
          await sendInvoiceEmail(admin, invoice.id);
        }
        return NextResponse.json({ success: true, invoice_id: invoice.id });
      }

      case "send": {
        if (!body.invoice_id)
          return NextResponse.json({ error: "invoice_id required" }, { status: 400 });
        // Re-send the invoice email only; collection stays on the due-date path
        // (daily cron) or the explicit "collect" action.
        const sent = await sendInvoiceEmail(admin, body.invoice_id);
        return NextResponse.json({ success: true, ...sent });
      }

      case "collect": {
        if (!body.invoice_id)
          return NextResponse.json({ error: "invoice_id required" }, { status: 400 });
        const result = await collectInvoiceViaDD(admin, stripe, body.invoice_id);
        return NextResponse.json({ success: result.started, ...result });
      }

      case "mark_paid": {
        if (!body.invoice_id)
          return NextResponse.json({ error: "invoice_id required" }, { status: 400 });
        await markInvoicePaid(admin, body.invoice_id);
        return NextResponse.json({ success: true });
      }

      case "void": {
        if (!body.invoice_id)
          return NextResponse.json({ error: "invoice_id required" }, { status: 400 });
        await voidInvoice(admin, body.invoice_id);
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    console.error("[admin/invoices] action failed:", e);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
