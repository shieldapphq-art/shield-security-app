/**
 * Server-side storage for agency quotes and invoices.
 *
 * These used to live in localStorage, which meant an invoice raised on one
 * machine was invisible everywhere else. Both are now rows in agency_quotes /
 * agency_invoices, scoped to the owning agency by RLS (migration 0083).
 */
import { createClient } from "@/lib/supabase/client";

export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";
export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue";
export type InvoiceSource = "manual" | "shifts" | "quote";

export type QuoteLineItem = {
  id: string;
  description: string;
  quantity: number;
  hours: number;
  rate: number;
};

export type Quote = {
  id: string;
  quoteNumber: string;
  clientName: string;
  clientEmail: string;
  clientReference: string;
  clientAddress: string;
  eventName: string;
  eventDate: string;
  eventLocation: string;
  lineItems: QuoteLineItem[];
  notes: string;
  validUntil: string;
  status: QuoteStatus;
  createdAt: string;
  /** Set when a venue requested this quote from the agency. */
  venueId?: string | null;
  bookingId?: string | null;
  requestedByVenue?: boolean;
  requestNotes?: string | null;
};

export type InvoiceLineItem = {
  id: string;
  description: string;
  date: string;
  staffName: string;
  hours: number;
  rate: number;
  /** Set when the line came from a worked shift, so it is not billed twice. */
  shiftId?: string;
};

/** A shift that has been worked and can be turned into an invoice line. */
export type BillableShift = {
  id: string;
  bookingId: string | null;
  clientName: string;
  date: string;
  staffName: string;
  hours: number;
  rate: number;
};

export type Invoice = {
  id: string;
  invoiceNumber: string;
  quoteId: string | null;
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  clientReference: string;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  vatRate: number;
  vat: number;
  total: number;
  status: InvoiceStatus;
  source: InvoiceSource;
  issueDate: string;
  dueDate: string;
  paidDate?: string;
  notes?: string;
  /** Set when a venue requested this invoice from the agency. */
  venueId?: string | null;
  bookingId?: string | null;
  requestedByVenue?: boolean;
  requestNotes?: string | null;
};

/** DATE columns reject empty strings, which the forms produce for untouched fields. */
function dateOrNull(value: string | undefined): string | null {
  return value && value.trim() ? value : null;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function rowToQuote(row: any): Quote {
  return {
    id: row.id,
    quoteNumber: row.quote_number,
    clientName: row.client_name ?? "",
    clientEmail: row.client_email ?? "",
    clientReference: row.client_reference ?? "",
    clientAddress: row.client_address ?? "",
    eventName: row.event_name ?? "",
    eventDate: row.event_date ?? "",
    eventLocation: row.event_location ?? "",
    lineItems: Array.isArray(row.line_items)
      ? row.line_items.map((item: any, index: number) => ({
          id: item.id ?? String(index + 1),
          description: item.description ?? "",
          quantity: num(item.quantity),
          hours: num(item.hours),
          rate: num(item.rate),
        }))
      : [],
    notes: row.notes ?? "",
    validUntil: row.valid_until ?? "",
    status: (row.status ?? "draft") as QuoteStatus,
    createdAt: (row.created_at ?? "").split("T")[0],
    venueId: row.venue_id ?? null,
    bookingId: row.booking_id ?? null,
    requestedByVenue: row.requested_by_venue ?? false,
    requestNotes: row.request_notes ?? null,
  };
}

function rowToInvoice(row: any): Invoice {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    quoteId: row.quote_id ?? null,
    clientName: row.client_name ?? "",
    clientEmail: row.client_email ?? "",
    clientAddress: row.client_address ?? "",
    clientReference: row.client_reference ?? "",
    lineItems: Array.isArray(row.line_items)
      ? row.line_items.map((item: any, index: number) => ({
          id: item.id ?? String(index + 1),
          description: item.description ?? "",
          date: item.date ?? "",
          staffName: item.staffName ?? "",
          hours: num(item.hours),
          rate: num(item.rate),
          shiftId: item.shiftId ?? undefined,
        }))
      : [],
    subtotal: num(row.subtotal),
    vatRate: num(row.vat_rate),
    vat: num(row.vat),
    total: num(row.total),
    status: (row.status ?? "draft") as InvoiceStatus,
    source: (row.source ?? "manual") as InvoiceSource,
    issueDate: row.issue_date ?? "",
    dueDate: row.due_date ?? "",
    paidDate: row.paid_date ?? undefined,
    notes: row.notes ?? undefined,
    venueId: row.venue_id ?? null,
    bookingId: row.booking_id ?? null,
    requestedByVenue: row.requested_by_venue ?? false,
    requestNotes: row.request_notes ?? null,
  };
}

export async function fetchQuotes(): Promise<Quote[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("agency_quotes")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []).map(rowToQuote);
}

export async function fetchInvoices(): Promise<Invoice[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("agency_invoices")
    .select("*")
    .order("issue_date", { ascending: false });

  if (error) throw error;
  return (data ?? []).map(rowToInvoice);
}

/**
 * Worked shifts for the agency that no existing invoice already bills, so the
 * "create from shifts" tab shows genuinely unbilled work.
 */
export async function fetchBillableShifts(
  agencyId: string,
  alreadyInvoicedShiftIds: Set<string>,
): Promise<BillableShift[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("shifts")
    .select(`
      id,
      booking_id,
      hours_worked,
      hourly_rate,
      scheduled_start,
      actual_start,
      personnel:personnel_id(display_name),
      booking:booking_id(event_name, site_label, venue:venue_id(name))
    `)
    .eq("agency_id", agencyId)
    .eq("status", "checked_out")
    .order("scheduled_start", { ascending: false });

  if (error) throw error;

  return (data ?? [])
    .filter((row: any) => !alreadyInvoicedShiftIds.has(row.id))
    .map((row: any) => {
      const booking = row.booking;
      const start = row.actual_start || row.scheduled_start;
      return {
        id: row.id,
        bookingId: row.booking_id ?? null,
        clientName:
          booking?.venue?.name || booking?.site_label || booking?.event_name || "Client",
        date: start ? String(start).split("T")[0] : "",
        staffName: row.personnel?.display_name || "Security staff",
        hours: num(row.hours_worked),
        rate: num(row.hourly_rate),
      };
    })
    .filter((shift: BillableShift) => shift.hours > 0);
}

/** Every shift id already covered by an invoice line. */
export function invoicedShiftIds(invoices: Invoice[]): Set<string> {
  const ids = new Set<string>();
  for (const invoice of invoices) {
    for (const item of invoice.lineItems) {
      if (item.shiftId) ids.add(item.shiftId);
    }
  }
  return ids;
}

/** Quote ids that already have a linked invoice. */
export function invoicedQuoteIds(invoices: Invoice[]): Set<string> {
  const ids = new Set<string>();
  for (const invoice of invoices) {
    if (invoice.quoteId) ids.add(invoice.quoteId);
  }
  return ids;
}

/** Quotes that can still be turned into a draft invoice. */
export function billableQuotesForInvoice(quotes: Quote[], invoices: Invoice[]): Quote[] {
  const invoiced = invoicedQuoteIds(invoices);
  return quotes.filter(
    (q) => !invoiced.has(q.id) && q.status !== "rejected" && q.status !== "expired",
  );
}

/** Empty string while clearing a numeric field so backspace works naturally. */
export type NumericField = number | "";

export function coerceIntField(value: NumericField, min = 1): number {
  if (value === "") return min;
  const n = typeof value === "number" ? value : parseInt(String(value), 10);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.round(n));
}

export function coerceFloatField(value: NumericField, min = 0): number {
  if (value === "") return min;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, n);
}

export function staffLineTotal(item: {
  quantity: NumericField;
  hours: NumericField;
  rate: NumericField;
}): number {
  const q = item.quantity === "" ? 0 : Number(item.quantity) || 0;
  const h = item.hours === "" ? 0 : Number(item.hours) || 0;
  const r = item.rate === "" ? 0 : Number(item.rate) || 0;
  return q * h * r;
}

type QuoteInput = Omit<Quote, "id" | "createdAt"> & { id?: string };

export async function saveQuote(agencyId: string, quote: QuoteInput): Promise<Quote> {
  const supabase = createClient();
  const payload = {
    agency_id: agencyId,
    quote_number: quote.quoteNumber,
    client_name: quote.clientName,
    client_email: quote.clientEmail,
    client_reference: quote.clientReference,
    client_address: quote.clientAddress,
    event_name: quote.eventName,
    event_date: dateOrNull(quote.eventDate),
    event_location: quote.eventLocation,
    line_items: quote.lineItems,
    notes: quote.notes,
    valid_until: dateOrNull(quote.validUntil),
    status: quote.status,
    updated_at: new Date().toISOString(),
  };

  const query = quote.id
    ? supabase.from("agency_quotes").update(payload).eq("id", quote.id)
    : supabase.from("agency_quotes").insert(payload);

  const { data, error } = await query.select("*").single();
  if (error) throw error;
  return rowToQuote(data);
}

export async function updateQuoteStatus(id: string, status: QuoteStatus): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("agency_quotes")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteQuote(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("agency_quotes").delete().eq("id", id);
  if (error) throw error;
}

type InvoiceInput = Omit<Invoice, "id"> & { id?: string };

export async function saveInvoice(agencyId: string, invoice: InvoiceInput): Promise<Invoice> {
  const supabase = createClient();
  const payload = {
    agency_id: agencyId,
    invoice_number: invoice.invoiceNumber,
    quote_id: invoice.quoteId,
    client_name: invoice.clientName,
    client_email: invoice.clientEmail,
    client_address: invoice.clientAddress,
    client_reference: invoice.clientReference,
    line_items: invoice.lineItems,
    subtotal: invoice.subtotal,
    vat_rate: invoice.vatRate,
    vat: invoice.vat,
    total: invoice.total,
    status: invoice.status,
    source: invoice.source,
    issue_date: dateOrNull(invoice.issueDate),
    due_date: dateOrNull(invoice.dueDate),
    paid_date: dateOrNull(invoice.paidDate),
    notes: invoice.notes ?? null,
    updated_at: new Date().toISOString(),
  };

  const query = invoice.id
    ? supabase.from("agency_invoices").update(payload).eq("id", invoice.id)
    : supabase.from("agency_invoices").insert(payload);

  const { data, error } = await query.select("*").single();
  if (error) throw error;
  return rowToInvoice(data);
}

export async function updateInvoiceStatus(
  id: string,
  status: InvoiceStatus,
  paidDate?: string,
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("agency_invoices")
    .update({
      status,
      paid_date: dateOrNull(paidDate),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

/**
 * Sequence numbers are derived from the agency's existing documents rather than
 * a DB sequence, so gaps from deleted drafts do not shift future numbers. The
 * unique constraint on (agency_id, number) is the real guard against clashes.
 */
export function nextQuoteNumber(existing: Quote[]): string {
  const highest = existing.reduce((max, q) => {
    const match = /^Q-(\d+)$/.exec(q.quoteNumber);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `Q-${String(highest + 1).padStart(3, "0")}`;
}

export function nextInvoiceNumber(existing: Invoice[]): string {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const highest = existing.reduce((max, inv) => {
    if (!inv.invoiceNumber.startsWith(prefix)) return max;
    const n = Number(inv.invoiceNumber.slice(prefix.length));
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}
