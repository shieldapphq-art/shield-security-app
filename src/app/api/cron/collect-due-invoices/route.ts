/**
 * Daily Invoice Collection + Dunning (invoice + Direct Debit rail)
 *
 * Runs every day and does two things for the 'invoice_dd' rail:
 *   1. Collect: for every sent invoice whose due date has arrived, pull the
 *      Bacs Direct Debit. This is where the venue's credit term actually ends —
 *      the weekly invoicing job only raises + emails the invoice; money is only
 *      collected here, on the due date, so the venue keeps the terms promised.
 *   2. Dunning: flag any past-due invoice we could not auto-collect (no active
 *      mandate) as overdue and nudge the venue.
 *
 * Bacs settles asynchronously; the Stripe webhook flips the invoice to 'paid'
 * (and the linked bookings to 'paid') when it clears, which is what lets the
 * weekly guard-payout batch release the guards.
 *
 * Gated behind INVOICE_DD_ENABLED, matching the rest of the invoice/DD rail.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { requireCronAuth } from "@/lib/auth/cronAuth";
import {
  collectDueInvoices,
  markOverdueInvoices,
} from "@/lib/invoices/platformInvoices";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const stripeSecretKey = process.env.STRIPE_SECRET_KEY!;

const stripe = new Stripe(stripeSecretKey, { apiVersion: "2026-01-28.clover" });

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

    // Collect first so an invoice reaching its due date today starts collection
    // rather than being flagged overdue in the same run.
    const collection = await collectDueInvoices(supabase, stripe);
    const overdueMarked = await markOverdueInvoices(supabase);

    return NextResponse.json({
      success: true,
      collections_started: collection.collected,
      collections_attempted: collection.attempted,
      overdue_marked: overdueMarked,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("[COLLECT-DUE-INVOICES] Error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
