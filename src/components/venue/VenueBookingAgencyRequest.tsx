"use client";

import { useEffect, useState } from "react";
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

/**
 * Lets a venue request a quote (before the job) or an invoice (after the work)
 * from an agency, tied to this booking. Shown only in the venue view of a
 * booking. The agency completes and sends the document.
 */
export function VenueBookingAgencyRequest({
  bookingId,
  mode,
  eventName,
  eventDate,
}: {
  bookingId: string;
  /** "invoice" once the booking has completed/checked-out work; else "quote". */
  mode: "quote" | "invoice";
  eventName?: string;
  eventDate?: string | null;
}) {
  const [agencies, setAgencies] = useState<AgencyOption[]>([]);
  const [agencyId, setAgencyId] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [venueName, setVenueName] = useState("Your venue");
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await authedFetch("/api/venue/agency-docs");
        const data = await res.json();
        if (res.ok) {
          setAgencies(data.agencies ?? []);
          if (data.venueName) setVenueName(data.venueName);
        }
      } catch {
        // non-fatal — the picker just stays empty
      }
    })();
  }, []);

  const submit = async () => {
    if (!agencyId) {
      setError("Choose an agency first.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const path =
        mode === "invoice"
          ? "/api/venue/agency-docs/request-invoice"
          : "/api/venue/agency-docs/request-quote";
      const res = await authedFetch(path, {
        method: "POST",
        body: JSON.stringify({ agencyId, bookingId, notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not send request.");
        return;
      }
      setDone(true);
      setOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const downloadPdf = () => {
    const name = agencyName.trim() || agencies.find((a) => a.id === agencyId)?.name || "";
    generateRequestPDF({
      docType: mode,
      fromVenue: venueName,
      toAgency: name,
      eventName,
      eventDate,
      notes,
    });
  };

  const label = mode === "invoice" ? "Request invoice from agency" : "Request quote from agency";

  if (done) {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
        Request sent. The agency will see it in their {mode === "invoice" ? "Invoices" : "Quotes"}{" "}
        and you can track it under Settings → Billing.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Agency billing</h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            {mode === "invoice"
              ? "Ask an agency to invoice you for the work on this booking."
              : "Ask an agency to quote for staffing this booking."}
          </p>
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 rounded-lg bg-purple-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-purple-400"
        >
          {open ? "Close" : label}
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-3">
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-xs text-zinc-500">Agency on Shield (optional)</span>
            <select
              value={agencyId}
              onChange={(e) => {
                const id = e.target.value;
                const name = agencies.find((a) => a.id === id)?.name ?? "";
                setAgencyId(id);
                setAgencyName((prev) => (prev && prev !== name ? prev : name));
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
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              placeholder="e.g. Redline Security Ltd"
              className="w-full rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder-zinc-600 focus:border-purple-500/40 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-zinc-500">Note to the agency (optional)</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder={
                mode === "invoice"
                  ? "Anything they should know before invoicing"
                  : "Staff numbers, times, licensing needed"
              }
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
              onClick={submit}
              disabled={submitting || !agencyId}
              title={!agencyId ? "Pick an agency on Shield to send in-app" : undefined}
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
    </div>
  );
}
