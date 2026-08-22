import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";
import { formatCurrency } from "@/lib/stripe";
import { invoiceDisplayNumber } from "@/lib/invoices/platformInvoices";
import { isAdmin } from "@/lib/auth/isAdmin";
import { InvoiceRowActions, GenerateForVenue } from "./InvoiceActions";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, string> = {
  draft: "text-zinc-400",
  sent: "text-sky-400",
  paid: "text-emerald-400",
  overdue: "text-red-400",
  void: "text-zinc-500",
};

async function loadData() {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  const { data: invoices } = await admin
    .from("platform_invoices")
    .select(
      "id, venue_id, subtotal, total, status, due_date, sent_at, paid_at, created_at, stripe_payment_intent_id",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  const invRows = (invoices as any[]) ?? [];

  // Venues on the invoice_dd rail + how much is waiting to be billed.
  const { data: venues } = await admin
    .from("venues")
    .select("id, name, dd_mandate_status, billing_method")
    .eq("billing_method", "invoice_dd")
    .limit(200);
  const venueRows = (venues as any[]) ?? [];

  const venueIds = [
    ...new Set([
      ...invRows.map((i) => i.venue_id),
      ...venueRows.map((v) => v.id),
    ].filter(Boolean)),
  ];
  const { data: venueNames } = venueIds.length
    ? await admin.from("venues").select("id, name").in("id", venueIds)
    : { data: [] as any[] };
  const nameById = new Map((venueNames as any[] ?? []).map((v) => [v.id, v.name]));

  // Un-invoiced confirmed shift payments per invoice_dd venue.
  const billableByVenue = new Map<string, { count: number; total: number }>();
  if (venueRows.length) {
    const { data: pending } = await admin
      .from("shift_payments")
      .select("venue_id, gross_amount")
      .in(
        "venue_id",
        venueRows.map((v) => v.id),
      )
      .eq("escrow_status", "confirmed")
      .is("platform_invoice_id", null)
      .limit(2000);
    for (const p of (pending as any[]) ?? []) {
      const cur = billableByVenue.get(p.venue_id) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += p.gross_amount ?? 0;
      billableByVenue.set(p.venue_id, cur);
    }
  }

  return { invRows, venueRows, nameById, billableByVenue };
}

export default async function AdminInvoicesPage() {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (!isAdmin((profile as { role?: string } | null)?.role, user.email)) redirect("/");

  const { invRows, venueRows, nameById, billableByVenue } = await loadData();

  const outstanding = invRows
    .filter((i) => i.status === "sent" || i.status === "overdue")
    .reduce((s, i) => s + (i.total ?? 0), 0);
  const paidTotal = invRows
    .filter((i) => i.status === "paid")
    .reduce((s, i) => s + (i.total ?? 0), 0);
  const overdueCount = invRows.filter((i) => i.status === "overdue").length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Invoices — Ops</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Raise, send, collect and reconcile venue invoices (invoice + Direct Debit rail).
          </p>
        </div>
        <Link
          href="/d/admin/payments"
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-200 hover:bg-white/10"
        >
          Payments ops →
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Outstanding" value={formatCurrency(outstanding)} tone="text-sky-400" />
        <StatCard label="Collected (paid)" value={formatCurrency(paidTotal)} tone="text-emerald-400" />
        <StatCard label="Overdue" value={String(overdueCount)} tone="text-red-400" />
        <StatCard label="Invoices" value={String(invRows.length)} />
      </div>

      <Section title={`Ready to bill — invoice_dd venues (${venueRows.length})`}>
        {venueRows.length === 0 ? (
          <Empty>No venues on the invoice + Direct Debit rail yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Venue</th>
                  <th className="px-4 py-3 font-medium">Mandate</th>
                  <th className="px-4 py-3 font-medium">Un-invoiced shifts</th>
                  <th className="px-4 py-3 font-medium">Billable</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {venueRows.map((v) => {
                  const b = billableByVenue.get(v.id) ?? { count: 0, total: 0 };
                  return (
                    <tr key={v.id} className="text-zinc-300">
                      <td className="px-4 py-3">{v.name ?? nameById.get(v.id) ?? v.id}</td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            v.dd_mandate_status === "active"
                              ? "text-emerald-400"
                              : "text-amber-400"
                          }
                        >
                          {v.dd_mandate_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">{b.count}</td>
                      <td className="px-4 py-3">{formatCurrency(b.total)}</td>
                      <td className="px-4 py-3">
                        <GenerateForVenue venueId={v.id} disabled={b.count === 0} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={`All invoices (${invRows.length})`}>
        {invRows.length === 0 ? (
          <Empty>No invoices raised yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Invoice</th>
                  <th className="px-4 py-3 font-medium">Venue</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Due</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {invRows.map((i) => (
                  <tr key={i.id} className="text-zinc-300">
                    <td className="px-4 py-3 font-mono text-xs">{invoiceDisplayNumber(i)}</td>
                    <td className="px-4 py-3">{nameById.get(i.venue_id) ?? "—"}</td>
                    <td className="px-4 py-3">{formatCurrency(i.total ?? 0)}</td>
                    <td className="px-4 py-3">
                      <span className={STATUS_TONE[i.status] ?? "text-zinc-400"}>{i.status}</span>
                    </td>
                    <td className="px-4 py-3">
                      {i.due_date ? new Date(i.due_date).toLocaleDateString("en-GB") : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <InvoiceRowActions invoiceId={i.id} status={i.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className={`text-2xl font-bold ${tone ?? "text-white"}`}>{value}</div>
      <div className="mt-1 text-xs text-zinc-400">{label}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-zinc-500">
      {children}
    </div>
  );
}
