/**
 * Agency quotes & invoices — mobile Supabase writes under RLS.
 * Mirrors src/lib/agency/quotesInvoices.ts for create/edit on device.
 */
import { supabase } from "../supabase";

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
  shiftId?: string;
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
  venueId?: string | null;
  bookingId?: string | null;
  requestedByVenue?: boolean;
  requestNotes?: string | null;
};

// Number-or-in-progress-text: TextInputs need to hold intermediate values like
// "12." while the user types; coerceIntField/coerceFloatField parse on save.
export type NumericField = number | string;

function sb() {
  if (!supabase) throw new Error("Not connected");
  return supabase;
}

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

export async function fetchQuotesFull(): Promise<Quote[]> {
  const { data, error } = await sb().from("agency_quotes").select("*").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(rowToQuote);
}

export async function fetchInvoicesFull(): Promise<Invoice[]> {
  const { data, error } = await sb().from("agency_invoices").select("*").order("issue_date", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(rowToInvoice);
}

export async function fetchQuoteById(id: string): Promise<Quote | null> {
  const { data, error } = await sb().from("agency_quotes").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? rowToQuote(data) : null;
}

export async function fetchInvoiceById(id: string): Promise<Invoice | null> {
  const { data, error } = await sb().from("agency_invoices").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? rowToInvoice(data) : null;
}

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

export function invoiceLineTotal(item: { hours: NumericField; rate: NumericField }): number {
  const h = item.hours === "" ? 0 : Number(item.hours) || 0;
  const r = item.rate === "" ? 0 : Number(item.rate) || 0;
  return h * r;
}

export function quoteTotal(lineItems: QuoteLineItem[]): number {
  return lineItems.reduce((sum, item) => sum + item.quantity * item.hours * item.rate, 0);
}

export function invoiceTotals(lineItems: InvoiceLineItem[], vatRate = 20) {
  const subtotal = lineItems.reduce((sum, item) => sum + item.hours * item.rate, 0);
  const vat = subtotal * (vatRate / 100);
  return { subtotal, vatRate, vat, total: subtotal + vat };
}

export function invoicedQuoteIds(invoices: Invoice[]): Set<string> {
  const ids = new Set<string>();
  for (const invoice of invoices) {
    if (invoice.quoteId) ids.add(invoice.quoteId);
  }
  return ids;
}

export function billableQuotesForInvoice(quotes: Quote[], invoices: Invoice[]): Quote[] {
  const invoiced = invoicedQuoteIds(invoices);
  return quotes.filter(
    (q) => !invoiced.has(q.id) && q.status !== "rejected" && q.status !== "expired",
  );
}

type QuoteInput = Omit<Quote, "id" | "createdAt"> & { id?: string };

export async function saveQuote(agencyId: string, quote: QuoteInput): Promise<Quote> {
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
    ? sb().from("agency_quotes").update(payload).eq("id", quote.id)
    : sb().from("agency_quotes").insert(payload);

  const { data, error } = await query.select("*").single();
  if (error) throw new Error(error.message);
  return rowToQuote(data);
}

type InvoiceInput = Omit<Invoice, "id"> & { id?: string };

export async function saveInvoice(agencyId: string, invoice: InvoiceInput): Promise<Invoice> {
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
    ? sb().from("agency_invoices").update(payload).eq("id", invoice.id)
    : sb().from("agency_invoices").insert(payload);

  const { data, error } = await query.select("*").single();
  if (error) throw new Error(error.message);
  return rowToInvoice(data);
}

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

export function isoDate(d: Date): string {
  return d.toISOString().split("T")[0];
}

export function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

export function quoteToInvoiceLines(quote: Quote): InvoiceLineItem[] {
  return quote.lineItems.map((item, index) => ({
    id: String(index + 1),
    description: item.description || quote.eventName || "Security services",
    date: quote.eventDate || isoDate(new Date()),
    staffName: `${item.quantity} × staff`,
    hours: item.quantity * item.hours,
    rate: item.rate,
  }));
}
