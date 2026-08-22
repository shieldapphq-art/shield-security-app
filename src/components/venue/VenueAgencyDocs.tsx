"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { generateRequestPDF } from "@/lib/exports/pdf-generator";

async function authedFetch(path: string, init?: RequestInit) {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
}

type AgencyOption = { id: string; name: string };

type QuoteRow = {
  id: string;
  number: string;
  status: string;
  eventName: string;
  eventDate: string | null;
  total: number;
  agencyName: string;
  requestedByVenue: boolean;
};

type InvoiceRow = {
  id: string;
  number: string;
  status: string;
  total: number;
  dueDate: string | null;
  agencyName: string;
  requestedByVenue: boolean;
};

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-zinc-500/15 text-zinc-300",
  sent: "bg-sky-500/15 text-sky-300",
  accepted: "bg-emerald-500/15 text-emerald-300",
  paid: "bg-emerald-500/15 text-emerald-300",
  rejected: "bg-red-500/15 text-red-300",
  expired: "bg-zinc-700/30 text-zinc-500",
  overdue: "bg-red-500/15 text-red-300",
};

function statusPill(status: string) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? "bg-zinc-500/15 text-zinc-300"}`}
    >
      {status}
    </span>
  );
}

export function VenueAgencyDocs() {
  const [loading, setLoading] = useState(true);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [agencies, setAgencies] = useState<AgencyOption[]>([]);
  const [venueName, setVenueName] = useState("Your venue");

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    agencyId: "",
    agencyName: "",
    eventName: "",
    eventDate: "",
    eventLocation: "",
    notes: "",
  });

  const reload = useCallback(async () => {
    try {
      const res = await authedFetch("/api/venue/agency-docs");
      const data = await res.json();
      if (res.ok) {
        setQuotes(data.quotes ?? []);
        setInvoices(data.invoices ?? []);
        setAgencies(data.agencies ?? []);
        if (data.venueName) setVenueName(data.venueName);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const resetForm = () =>
    setForm({
      agencyId: "",
      agencyName: "",
      eventName: "",
      eventDate: "",
      eventLocation: "",
      notes: "",
    });

  const submitRequest = async () => {
    if (!form.agencyId) {
      setFormError("Pick an agency on Shield to send an in-app request, or use Download PDF.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await authedFetch("/api/venue/agency-docs/request-quote", {
        method: "POST",
        body: JSON.stringify({
          agencyId: form.agencyId,
          eventName: form.eventName,
          eventDate: form.eventDate || null,
          eventLocation: form.eventLocation,
          notes: form.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Could not send request.");
        return;
      }
      setShowForm(false);
      resetForm();
      await reload();
    } finally {
      setSubmitting(false);
    }
  };

  const downloadPdf = () => {
    const agencyName =
      form.agencyName.trim() ||
      agencies.find((a) => a.id === form.agencyId)?.name ||
      "";
    generateRequestPDF({
      docType: "quote",
      fromVenue: venueName,
      toAgency: agencyName,
      eventName: form.eventName,
      eventDate: form.eventDate || null,
      eventLocation: form.eventLocation,
      notes: form.notes,
    });
  };

  const hasDocs = quotes.length > 0 || invoices.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-400">
          Quotes and invoices from agencies you work with. Ask an agency to price a job, or request
          an invoice for completed work from a booking.
        </p>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="shrink-0 rounded-lg bg-purple-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-purple-400"
        >
          {showForm ? "Close" : "Request a quote"}
        </button>
      </div>

      {showForm && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
          {formError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {formError}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">
                Agency on Shield (optional)
              </span>
              <select
                value={form.agencyId}
                onChange={(e) => {
                  const id = e.target.value;
                  const name = agencies.find((a) => a.id === id)?.name ?? "";
                  setForm((f) => ({
                    ...f,
                    agencyId: id,
                    // Autofill the name from the picked agency unless the user typed their own.
                    agencyName: f.agencyName && f.agencyName !== name ? f.agencyName : name,
                  }));
                }}
                className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white focus:border-purple-500/40 focus:outline-none"
              >
                <option value="">Not on Shield / send manually…</option>
                {agencies.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Agency name (for the PDF)</span>
              <input
                value={form.agencyName}
                onChange={(e) => setForm((f) => ({ ...f, agencyName: e.target.value }))}
                placeholder="e.g. Redline Security Ltd"
                className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-purple-500/40 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Event name</span>
              <input
                value={form.eventName}
                onChange={(e) => setForm((f) => ({ ...f, eventName: e.target.value }))}
                placeholder="e.g. Saturday night cover"
                className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-purple-500/40 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Event date</span>
              <input
                type="date"
                value={form.eventDate}
                onChange={(e) => setForm((f) => ({ ...f, eventDate: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white focus:border-purple-500/40 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Location</span>
              <input
                value={form.eventLocation}
                onChange={(e) => setForm((f) => ({ ...f, eventLocation: e.target.value }))}
                placeholder="Venue / site"
                className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-purple-500/40 focus:outline-none"
              />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs text-zinc-500">What do you need?</span>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2}
              placeholder="e.g. 4 door supervisors, 8pm–2am, SIA licensed"
              className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-purple-500/40 focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              onClick={downloadPdf}
              className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-white/10"
            >
              Download PDF
            </button>
            <button
              onClick={submitRequest}
              disabled={submitting || !form.agencyId}
              title={!form.agencyId ? "Pick an agency on Shield to send in-app" : undefined}
              className="rounded-lg bg-purple-500 px-4 py-2 text-sm font-medium text-white hover:bg-purple-400 disabled:bg-zinc-700 disabled:text-zinc-400"
            >
              {submitting ? "Sending…" : "Send in-app request"}
            </button>
          </div>
          <p className="text-[11px] text-zinc-600">
            Send in-app if the agency is on Shield, or Download PDF to email it over yourself.
          </p>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-zinc-500">
          Loading…
        </div>
      ) : !hasDocs ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-zinc-500">
          No agency quotes or invoices yet. Request a quote above, or request an invoice from a
          booking once the work is done.
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium">Agency</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="text-zinc-300">
                      <td className="px-4 py-3 font-mono text-xs">{inv.number}</td>
                      <td className="px-4 py-3">{inv.agencyName}</td>
                      <td className="px-4 py-3">£{inv.total.toFixed(2)}</td>
                      <td className="px-4 py-3">{statusPill(inv.status)}</td>
                      <td className="px-4 py-3">
                        {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString("en-GB") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {quotes.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-zinc-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Quote</th>
                    <th className="px-4 py-3 font-medium">Agency</th>
                    <th className="px-4 py-3 font-medium">Event</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {quotes.map((q) => (
                    <tr key={q.id} className="text-zinc-300">
                      <td className="px-4 py-3 font-mono text-xs">{q.number}</td>
                      <td className="px-4 py-3">{q.agencyName}</td>
                      <td className="px-4 py-3">
                        {q.eventName || "—"}
                        {q.eventDate ? (
                          <span className="text-zinc-500">
                            {" "}
                            · {new Date(q.eventDate).toLocaleDateString("en-GB")}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        {q.total > 0 ? `£${q.total.toFixed(2)}` : "Pending"}
                      </td>
                      <td className="px-4 py-3">{statusPill(q.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
