"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type MandateStatus = "none" | "pending" | "active" | "failed";

async function authedFetch(path: string, init?: RequestInit) {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : {}),
      ...(init?.headers ?? {}),
    },
  });
}

export function VenueDirectDebitSetup() {
  const [status, setStatus] = useState<MandateStatus>("none");
  const [billingMethod, setBillingMethod] = useState<string>("card_capture");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const res = await authedFetch("/api/stripe/venue-dd/setup");
      if (res.ok) {
        const data = await res.json();
        setStatus((data.dd_mandate_status as MandateStatus) ?? "none");
        setBillingMethod(data.billing_method ?? "card_capture");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // Surface the result of the Stripe-hosted redirect.
    const params = new URLSearchParams(window.location.search);
    const dd = params.get("dd");
    if (dd === "success") {
      setNotice(
        "Direct Debit details submitted. The mandate confirms shortly and your status will update to Active.",
      );
    } else if (dd === "cancel") {
      setNotice("Direct Debit setup was cancelled.");
    }
  }, []);

  const startSetup = async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await authedFetch("/api/stripe/venue-dd/setup", {
        method: "POST",
        body: JSON.stringify({ origin: window.location.origin }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setError(data.error || "Could not start Direct Debit setup.");
        return;
      }
      // Redirect to the Stripe-hosted mandate page.
      window.location.href = data.url;
    } catch (e: any) {
      setError(e.message || "Something went wrong.");
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-zinc-500">Loading billing settings…</div>;
  }

  const statusBadge: Record<MandateStatus, { label: string; tone: string }> = {
    none: { label: "Not set up", tone: "text-zinc-400" },
    pending: { label: "Pending confirmation", tone: "text-amber-400" },
    active: { label: "Active", tone: "text-emerald-400" },
    failed: { label: "Failed — please retry", tone: "text-red-400" },
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Direct Debit</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Pay for shifts on a weekly invoice with 14-day Bacs Direct Debit
              instead of by card at booking.
            </p>
          </div>
          <span className={`text-xs font-medium ${statusBadge[status].tone}`}>
            {statusBadge[status].label}
          </span>
        </div>

        <div className="mt-3 text-xs text-zinc-500">
          Current billing method:{" "}
          <span className="text-zinc-300">
            {billingMethod === "invoice_dd"
              ? "Weekly invoice + Direct Debit"
              : billingMethod === "card_hold"
                ? "Card hold at booking"
                : "Card at booking"}
          </span>
        </div>

        {status === "active" && billingMethod !== "invoice_dd" && (
          <p className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2 text-xs text-emerald-200/90">
            Your mandate is active. Shield will switch your account to weekly
            invoicing once your Terms of Business are signed off.
          </p>
        )}

        {notice && (
          <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-zinc-300">
            {notice}
          </p>
        )}
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

        {status !== "active" && (
          <button
            onClick={startSetup}
            disabled={starting}
            className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
          >
            {starting
              ? "Redirecting…"
              : status === "failed"
                ? "Retry Direct Debit setup"
                : "Set up Direct Debit"}
          </button>
        )}
      </div>
    </div>
  );
}
