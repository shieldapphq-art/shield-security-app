"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { generateInvoicePDF } from "@/lib/exports/pdf-generator";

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

type LineItem = { shift_id?: string | null; description?: string; amount?: number };
type Invoice = {
  id: string;
  number: string;
  total: number;
  status: "draft" | "sent" | "paid" | "overdue" | "void";
  due_date: string | null;
  created_at: string;
  line_items: LineItem[];
};

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-zinc-500/15 text-zinc-300",
  sent: "bg-sky-500/15 text-sky-300",
  paid: "bg-emerald-500/15 text-emerald-300",
  overdue: "bg-red-500/15 text-red-300",
  void: "bg-zinc-700/30 text-zinc-500",
};

export function VenueInvoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [venueName, setVenueName] = useState<string>("Your venue");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await authedFetch("/api/venue/invoices");
        const data = await res.json();
        if (res.ok) {
          setInvoices(data.invoices ?? []);
          if (data.venueName) setVenueName(data.venueName);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const download = (inv: Invoice) => {
    generateInvoicePDF({
      invoiceNumber: inv.number,
      issueDate: inv.created_at,
      dueDate: inv.due_date ?? inv.created_at,
      from: { name: "Shield Security", email: "billing@shield-security.app" },
      to: { name: venueName },
      items: (inv.line_items ?? []).map((li) => ({
        description: li.description || "Security shift",
        quantity: 1,
        rate: (li.amount ?? 0) / 100,
        amount: (li.amount ?? 0) / 100,
      })),
      subtotal: inv.total / 100,
      total: inv.total / 100,
      notes:
        inv.status === "paid"
          ? "Paid — thank you."
          : "Collected by Bacs Direct Debit on your agreed terms.",
    });
  };

  if (loading) {
    return <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-zinc-500">Loading invoices…</div>;
  }

  if (invoices.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-zinc-500">
        No invoices yet. Once you post shifts on weekly billing, your invoices appear here.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="px-4 py-3 font-medium">Invoice</th>
            <th className="px-4 py-3 font-medium">Amount</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Due</th>
            <th className="px-4 py-3 font-medium"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {invoices.map((inv) => (
            <tr key={inv.id} className="text-zinc-300">
              <td className="px-4 py-3 font-mono text-xs">{inv.number}</td>
              <td className="px-4 py-3">£{(inv.total / 100).toFixed(2)}</td>
              <td className="px-4 py-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[inv.status] ?? "bg-zinc-500/15 text-zinc-300"}`}>
                  {inv.status}
                </span>
              </td>
              <td className="px-4 py-3">
                {inv.due_date ? new Date(inv.due_date).toLocaleDateString("en-GB") : "—"}
              </td>
              <td className="px-4 py-3 text-right">
                <button
                  onClick={() => download(inv)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                >
                  Download
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
