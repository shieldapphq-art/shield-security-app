/**
 * Platform Invoices (invoice + Direct Debit rail)
 *
 * Shared logic for the "invoice_dd" billing method: gather a venue's confirmed
 * but un-invoiced shifts, raise a single platform invoice, email it to the
 * venue, and (when a Bacs mandate is active) collect it by Direct Debit.
 *
 * Used by both the weekly cron (/api/cron/weekly-venue-invoices) and the admin
 * invoices console (/api/admin/invoices/*), so the two paths never drift.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { sendInvoice } from "@/lib/email";

export type InvoiceLineItem = {
  shift_id: string | null;
  description: string;
  amount: number; // pence
};

export type PlatformInvoice = {
  id: string;
  venue_id: string;
  invoice_number?: string | null;
  period_start: string | null;
  period_end: string | null;
  subtotal: number;
  total: number;
  currency: string;
  status: "draft" | "sent" | "paid" | "overdue" | "void";
  due_date: string | null;
  line_items: InvoiceLineItem[];
  stripe_payment_intent_id?: string | null;
  sent_at?: string | null;
  paid_at?: string | null;
  created_at: string;
};

/** Human-friendly invoice reference. Uses the stored invoice_number when the
 * migration has run, otherwise derives a stable reference from the id + date so
 * emails and the console always have something to show. */
export function invoiceDisplayNumber(inv: {
  id: string;
  invoice_number?: string | null;
  created_at?: string | null;
}): string {
  if (inv.invoice_number) return inv.invoice_number;
  const d = inv.created_at ? new Date(inv.created_at) : new Date();
  const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
  return `SH-${ym}-${inv.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

async function resolveVenueEmail(
  supabase: SupabaseClient,
  venue: { user_id?: string | null; email?: string | null },
): Promise<string | null> {
  if (venue.email) return venue.email;
  if (!venue.user_id) return null;
  try {
    const { data } = await (supabase as any).auth.admin.getUserById(venue.user_id);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}

/**
 * Build (but don't yet send) an invoice for a venue's confirmed, un-invoiced
 * shifts. Returns null when there is nothing to bill.
 */
export async function generateInvoiceForVenue(
  supabase: SupabaseClient,
  venueId: string,
  opts: { status?: "draft" | "sent"; termsDaysFallback?: number } = {},
): Promise<PlatformInvoice | null> {
  const nowIso = new Date().toISOString();

  const { data: venue } = await supabase
    .from("venues")
    .select("id, name, user_id, invoice_terms_days")
    .eq("id", venueId)
    .maybeSingle();
  if (!venue) return null;

  // Confirmed shift payments for this venue not yet attached to an invoice.
  const { data: payments } = await supabase
    .from("shift_payments")
    .select("id, shift_id, gross_amount, created_at")
    .eq("venue_id", venueId)
    .eq("escrow_status", "confirmed")
    .is("platform_invoice_id", null)
    .limit(500);

  const rows = (payments as any[]) ?? [];
  if (rows.length === 0) return null;

  const subtotal = rows.reduce((s, r) => s + (r.gross_amount ?? 0), 0);
  if (subtotal <= 0) return null;

  // Enrich line items with the event name + date for a readable invoice.
  const shiftIds = [...new Set(rows.map((r) => r.shift_id).filter(Boolean))];
  const { data: shifts } = shiftIds.length
    ? await supabase.from("shifts").select("id, booking_id, role").in("id", shiftIds)
    : { data: [] as any[] };
  const shiftById = new Map((shifts as any[] ?? []).map((s) => [s.id, s]));
  const bookingIds = [
    ...new Set((shifts as any[] ?? []).map((s) => s.booking_id).filter(Boolean)),
  ];
  const { data: bookings } = bookingIds.length
    ? await supabase.from("bookings").select("id, event_name, event_date").in("id", bookingIds)
    : { data: [] as any[] };
  const bookingById = new Map((bookings as any[] ?? []).map((b) => [b.id, b]));

  const lineItems: InvoiceLineItem[] = rows.map((r) => {
    const shift = shiftById.get(r.shift_id);
    const booking = shift ? bookingById.get(shift.booking_id) : null;
    const bits = [
      booking?.event_name ?? "Security shift",
      shift?.role ? `(${shift.role})` : null,
      booking?.event_date
        ? new Date(booking.event_date).toLocaleDateString("en-GB")
        : null,
    ].filter(Boolean);
    return { shift_id: r.shift_id ?? null, description: bits.join(" "), amount: r.gross_amount ?? 0 };
  });

  const termsDays =
    (venue as any).invoice_terms_days ?? opts.termsDaysFallback ?? 7;
  const dueDate = new Date(Date.now() + termsDays * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const status = opts.status ?? "draft";
  const { data: invoice, error } = await supabase
    .from("platform_invoices")
    .insert({
      venue_id: venueId,
      period_start: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
      period_end: nowIso.slice(0, 10),
      subtotal,
      total: subtotal,
      currency: "gbp",
      status,
      due_date: dueDate,
      line_items: lineItems,
      ...(status === "sent" ? { sent_at: nowIso } : {}),
    })
    .select("*")
    .single();

  if (error || !invoice) {
    console.error("[platformInvoices] insert failed:", error);
    return null;
  }

  const invoiceId = (invoice as any).id as string;

  // Link the shift payments to the invoice so they aren't billed twice.
  await supabase
    .from("shift_payments")
    .update({ platform_invoice_id: invoiceId })
    .in(
      "id",
      rows.map((r) => r.id),
    );

  return invoice as PlatformInvoice;
}

/**
 * Email the invoice to the venue and mark it 'sent'. Safe to call again to
 * resend. Returns whether the email was dispatched.
 */
export async function sendInvoiceEmail(
  supabase: SupabaseClient,
  invoiceId: string,
): Promise<{ sent: boolean; error?: string }> {
  const nowIso = new Date().toISOString();

  const { data: invoice } = await supabase
    .from("platform_invoices")
    .select("id, venue_id, total, due_date, created_at, status")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invoice) return { sent: false, error: "invoice_not_found" };

  const { data: venue } = await supabase
    .from("venues")
    .select("id, name, user_id, email")
    .eq("id", (invoice as any).venue_id)
    .maybeSingle();
  if (!venue) return { sent: false, error: "venue_not_found" };

  const to = await resolveVenueEmail(supabase, venue as any);

  // Always flip status to sent + stamp sent_at, even if we can't email, so the
  // console reflects that the invoice has been raised.
  await supabase
    .from("platform_invoices")
    .update({
      status: (invoice as any).status === "paid" ? "paid" : "sent",
      sent_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", invoiceId);

  // Notify the venue owner in-app regardless of email delivery.
  if ((venue as any).user_id) {
    await supabase.from("notifications").insert({
      user_id: (venue as any).user_id,
      type: "payment",
      title: "New invoice from Shield",
      body: `Invoice ${invoiceDisplayNumber(invoice as any)} for £${(
        ((invoice as any).total ?? 0) / 100
      ).toFixed(2)} has been issued.`,
      data: { invoice_id: invoiceId },
      is_read: false,
    });
  }

  if (!to) return { sent: false, error: "no_email_on_file" };

  const res = await sendInvoice(to, {
    invoiceNumber: invoiceDisplayNumber(invoice as any),
    amount: ((invoice as any).total ?? 0) / 100,
    dueDate: (invoice as any).due_date
      ? new Date((invoice as any).due_date).toLocaleDateString("en-GB")
      : "on receipt",
    venueName: (venue as any).name ?? "your venue",
  });

  return { sent: res.success, error: res.success ? undefined : res.error };
}

/**
 * Attempt to collect a sent invoice by Bacs Direct Debit. No-op unless the
 * venue has an active mandate + Stripe customer. Bacs settles asynchronously;
 * the Stripe webhook flips the invoice to 'paid' when it clears.
 */
export async function collectInvoiceViaDD(
  supabase: SupabaseClient,
  stripe: Stripe,
  invoiceId: string,
): Promise<{ started: boolean; error?: string }> {
  const nowIso = new Date().toISOString();

  const { data: invoice } = await supabase
    .from("platform_invoices")
    .select("id, venue_id, total, status, stripe_payment_intent_id")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invoice) return { started: false, error: "invoice_not_found" };
  if ((invoice as any).status === "paid") return { started: false, error: "already_paid" };
  if ((invoice as any).stripe_payment_intent_id)
    return { started: false, error: "collection_already_started" };

  const { data: venue } = await supabase
    .from("venues")
    .select("id, dd_mandate_status, stripe_customer_id")
    .eq("id", (invoice as any).venue_id)
    .maybeSingle();
  if (
    !venue ||
    (venue as any).dd_mandate_status !== "active" ||
    !(venue as any).stripe_customer_id
  ) {
    return { started: false, error: "no_active_mandate" };
  }

  const customerId = (venue as any).stripe_customer_id as string;

  // Charging a Bacs mandate off-session requires the specific payment method —
  // Stripe won't auto-pick the customer default for a PaymentIntent. Prefer the
  // customer's default, else fall back to their most recent Bacs mandate.
  let paymentMethodId: string | null = null;
  try {
    const customer = await stripe.customers.retrieve(customerId);
    if (customer && !(customer as any).deleted) {
      const dpm = (customer as any).invoice_settings?.default_payment_method;
      if (typeof dpm === "string") paymentMethodId = dpm;
    }
  } catch {
    // fall through to listing
  }
  if (!paymentMethodId) {
    const pms = await stripe.paymentMethods.list({
      customer: customerId,
      type: "bacs_debit",
      limit: 1,
    });
    paymentMethodId = pms.data[0]?.id ?? null;
  }
  if (!paymentMethodId) {
    return { started: false, error: "no_mandate_payment_method" };
  }

  try {
    const pi = await stripe.paymentIntents.create({
      amount: (invoice as any).total ?? 0,
      currency: "gbp",
      customer: customerId,
      payment_method: paymentMethodId,
      payment_method_types: ["bacs_debit"],
      confirm: true,
      off_session: true,
      metadata: { platform_invoice_id: invoiceId, venue_id: (invoice as any).venue_id },
    });
    await supabase
      .from("platform_invoices")
      .update({ stripe_payment_intent_id: pi.id, updated_at: nowIso })
      .eq("id", invoiceId);
    return { started: true };
  } catch (e) {
    console.error("[platformInvoices] DD collection failed:", e);
    return { started: false, error: e instanceof Error ? e.message : "dd_failed" };
  }
}

/**
 * Collect every invoice whose term is up.
 *
 * In the deferred-collection model an invoice is raised and emailed immediately
 * (starting the NET-x clock) but the Direct Debit is only pulled once the due
 * date arrives — so the venue gets the credit terms they were promised and we
 * never collect early. Picks up 'sent' invoices (and 'overdue' ones, in case a
 * mandate became active after the fact) whose due_date has passed and that have
 * no collection started yet.
 */
export async function collectDueInvoices(
  supabase: SupabaseClient,
  stripe: Stripe,
): Promise<{ collected: number; attempted: number }> {
  const today = new Date().toISOString().slice(0, 10);

  const { data: due } = await supabase
    .from("platform_invoices")
    .select("id")
    .in("status", ["sent", "overdue"])
    .is("stripe_payment_intent_id", null)
    .lte("due_date", today)
    .limit(500);

  let collected = 0;
  let attempted = 0;
  for (const inv of (due as { id: string }[]) ?? []) {
    attempted++;
    const res = await collectInvoiceViaDD(supabase, stripe, inv.id);
    if (res.started) collected++;
  }
  return { collected, attempted };
}

/**
 * Dunning: flag invoices we could not auto-collect.
 *
 * Only marks invoices 'overdue' when the due date has passed AND no collection
 * was ever started (stripe_payment_intent_id is null) — i.e. there was no active
 * mandate to pull from. Invoices with a collection in flight are left alone; the
 * Stripe webhook flips those to 'paid' or 'overdue' based on the Bacs outcome.
 */
export async function markOverdueInvoices(
  supabase: SupabaseClient,
): Promise<number> {
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  const { data: overdue } = await supabase
    .from("platform_invoices")
    .select("id, venue_id")
    .eq("status", "sent")
    .is("stripe_payment_intent_id", null)
    .lt("due_date", today)
    .limit(500);

  let marked = 0;
  for (const inv of (overdue as { id: string; venue_id: string }[]) ?? []) {
    await supabase
      .from("platform_invoices")
      .update({ status: "overdue", updated_at: nowIso })
      .eq("id", inv.id);

    const { data: venue } = await supabase
      .from("venues")
      .select("user_id")
      .eq("id", inv.venue_id)
      .maybeSingle();
    const venueUserId = (venue as { user_id?: string } | null)?.user_id;
    if (venueUserId) {
      await supabase.from("notifications").insert({
        user_id: venueUserId,
        type: "payment",
        title: "Invoice overdue",
        body: "An invoice on your account is now overdue. Please set up or reactivate your Direct Debit so we can collect payment.",
        data: { invoice_id: inv.id },
        is_read: false,
      });
    }
    marked++;
  }
  return marked;
}

/** Manually mark an invoice paid (e.g. venue paid off-platform / bank transfer). */
export async function markInvoicePaid(
  supabase: SupabaseClient,
  invoiceId: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  await supabase
    .from("platform_invoices")
    .update({ status: "paid", paid_at: nowIso, updated_at: nowIso })
    .eq("id", invoiceId);

  // Flip the bookings this invoice covered to 'paid' so the guard-payout batch
  // can release them (mirrors the Stripe webhook path for DD collection).
  const { data: invoicedPayments } = await supabase
    .from("shift_payments")
    .select("booking_id")
    .eq("platform_invoice_id", invoiceId);
  const bookingIds = [
    ...new Set(
      ((invoicedPayments as { booking_id: string }[] | null) ?? [])
        .map((p) => p.booking_id)
        .filter(Boolean),
    ),
  ];
  if (bookingIds.length) {
    await supabase
      .from("bookings")
      .update({ payment_status: "paid" })
      .in("id", bookingIds);
  }
}

/** Void an invoice and release its shifts so they can be re-invoiced later. */
export async function voidInvoice(
  supabase: SupabaseClient,
  invoiceId: string,
): Promise<void> {
  const nowIso = new Date().toISOString();
  await supabase
    .from("platform_invoices")
    .update({ status: "void", updated_at: nowIso })
    .eq("id", invoiceId);
  // Detach the shifts so a future invoice run can pick them up again.
  await supabase
    .from("shift_payments")
    .update({ platform_invoice_id: null })
    .eq("platform_invoice_id", invoiceId);
}
