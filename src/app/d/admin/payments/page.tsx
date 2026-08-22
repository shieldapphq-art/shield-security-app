import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";
import { formatCurrency } from "@/lib/stripe";
import { isAdmin } from "@/lib/auth/isAdmin";

export const dynamic = "force-dynamic";

type Blocker = "ready" | "waiting_funds" | "waiting_connect" | "disputed";

const BLOCKER_LABEL: Record<Blocker, string> = {
  ready: "Ready — pays next run",
  waiting_funds: "Waiting on venue funds",
  waiting_connect: "Guard payout not set up",
  disputed: "In dispute",
};

const BLOCKER_TONE: Record<Blocker, string> = {
  ready: "text-emerald-400",
  waiting_funds: "text-amber-400",
  waiting_connect: "text-red-400",
  disputed: "text-orange-400",
};

async function loadData() {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  // Pending guard payouts + why each is blocked.
  const { data: escrows } = await admin
    .from("escrow_transactions")
    .select("id, shift_id, booking_id, amount, created_at")
    .eq("transaction_type", "guard_payout")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);

  const escrowRows = (escrows as any[]) ?? [];
  const shiftIds = [...new Set(escrowRows.map((e) => e.shift_id).filter(Boolean))];
  const bookingIds = [...new Set(escrowRows.map((e) => e.booking_id).filter(Boolean))];

  const [{ data: shifts }, { data: bookings }] = await Promise.all([
    shiftIds.length
      ? admin.from("shifts").select("id, personnel_id, dispute_status").in("id", shiftIds)
      : Promise.resolve({ data: [] as any[] }),
    bookingIds.length
      ? admin.from("bookings").select("id, payment_status").in("id", bookingIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const shiftById = new Map((shifts as any[] ?? []).map((s) => [s.id, s]));
  const bookingById = new Map((bookings as any[] ?? []).map((b) => [b.id, b]));

  const personnelIds = [
    ...new Set((shifts as any[] ?? []).map((s) => s.personnel_id).filter(Boolean)),
  ];
  const { data: personnel } = personnelIds.length
    ? await admin.from("personnel").select("id, user_id, display_name").in("id", personnelIds)
    : { data: [] as any[] };
  const personnelById = new Map((personnel as any[] ?? []).map((p) => [p.id, p]));

  const userIds = [
    ...new Set((personnel as any[] ?? []).map((p) => p.user_id).filter(Boolean)),
  ];
  const { data: accounts } = userIds.length
    ? await admin
        .from("stripe_accounts")
        .select("user_id, payouts_enabled")
        .eq("account_type", "personnel")
        .in("user_id", userIds)
    : { data: [] as any[] };
  const payoutReadyByUser = new Map(
    (accounts as any[] ?? []).map((a) => [a.user_id, a.payouts_enabled === true]),
  );

  const pendingPayouts = escrowRows.map((e) => {
    const shift = shiftById.get(e.shift_id);
    const booking = bookingById.get(e.booking_id);
    const guard = shift ? personnelById.get(shift.personnel_id) : null;
    const fundsCleared =
      booking?.payment_status === "paid" || booking?.payment_status === "released";
    const disputed = shift?.dispute_status && shift.dispute_status !== "none";
    const payoutReady = guard ? payoutReadyByUser.get(guard.user_id) === true : false;

    let blocker: Blocker = "ready";
    if (disputed) blocker = "disputed";
    else if (!fundsCleared) blocker = "waiting_funds";
    else if (!payoutReady) blocker = "waiting_connect";

    return {
      id: e.id,
      amount: e.amount ?? 0,
      guardName: guard?.display_name ?? "Unknown guard",
      createdAt: e.created_at,
      blocker,
    };
  });

  // Open disputes needing an admin decision.
  const { data: disputes } = await admin
    .from("shifts")
    .select("id, booking_id, dispute_status, updated_at")
    .in("dispute_status", ["raised", "under_review"])
    .order("updated_at", { ascending: true })
    .limit(100);

  // Overdue platform invoices (table may not exist yet — fail soft).
  let overdueInvoices: any[] = [];
  try {
    const { data } = await admin
      .from("platform_invoices")
      .select("id, venue_id, total, due_date, status")
      .eq("status", "overdue")
      .order("due_date", { ascending: true })
      .limit(100);
    overdueInvoices = (data as any[]) ?? [];
  } catch {
    overdueInvoices = [];
  }

  // Bookings charged but never cleared (uncaptured / failed PIs).
  const { data: stuckBookings } = await admin
    .from("bookings")
    .select("id, event_name, payment_status, stripe_payment_intent_id, created_at")
    .not("stripe_payment_intent_id", "is", null)
    .not("payment_status", "in", '("paid","released","refunded")')
    .order("created_at", { ascending: false })
    .limit(50);

  return {
    pendingPayouts,
    disputes: (disputes as any[]) ?? [],
    overdueInvoices,
    stuckBookings: (stuckBookings as any[]) ?? [],
  };
}

export default async function AdminPaymentsPage() {
  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (!isAdmin((profile as { role?: string } | null)?.role, user.email)) {
    redirect("/");
  }

  const { pendingPayouts, disputes, overdueInvoices, stuckBookings } = await loadData();

  const totalPending = pendingPayouts.reduce((sum, p) => sum + p.amount, 0);
  const blockedConnect = pendingPayouts.filter((p) => p.blocker === "waiting_connect").length;
  const blockedFunds = pendingPayouts.filter((p) => p.blocker === "waiting_funds").length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Payments — Ops</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Money that needs attention: pending payouts, blocked guards, disputes, and overdue invoices.
          </p>
        </div>
        <Link
          href="/d/admin/invoices"
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-200 hover:bg-white/10"
        >
          Invoices ops →
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Pending payout total" value={formatCurrency(totalPending)} />
        <StatCard label="Pending payouts" value={String(pendingPayouts.length)} />
        <StatCard label="Blocked: no payout account" value={String(blockedConnect)} tone="text-red-400" />
        <StatCard label="Blocked: venue funds" value={String(blockedFunds)} tone="text-amber-400" />
      </div>

      <Section title={`Pending guard payouts (${pendingPayouts.length})`}>
        {pendingPayouts.length === 0 ? (
          <Empty>No pending payouts.</Empty>
        ) : (
          <Table
            headers={["Guard", "Amount", "Status", "Since"]}
            rows={pendingPayouts.map((p) => [
              p.guardName,
              formatCurrency(p.amount),
              <span key="s" className={BLOCKER_TONE[p.blocker]}>
                {BLOCKER_LABEL[p.blocker]}
              </span>,
              p.createdAt ? new Date(p.createdAt).toLocaleDateString("en-GB") : "—",
            ])}
          />
        )}
      </Section>

      <Section title={`Open disputes (${disputes.length})`}>
        {disputes.length === 0 ? (
          <Empty>No open disputes.</Empty>
        ) : (
          <Table
            headers={["Shift", "Status", "Updated"]}
            rows={disputes.map((d) => [
              d.id,
              d.dispute_status,
              d.updated_at ? new Date(d.updated_at).toLocaleString("en-GB") : "—",
            ])}
          />
        )}
      </Section>

      <Section title={`Overdue invoices (${overdueInvoices.length})`}>
        {overdueInvoices.length === 0 ? (
          <Empty>No overdue invoices.</Empty>
        ) : (
          <Table
            headers={["Invoice", "Amount", "Due"]}
            rows={overdueInvoices.map((i) => [
              i.id,
              formatCurrency(i.total ?? 0),
              i.due_date ? new Date(i.due_date).toLocaleDateString("en-GB") : "—",
            ])}
          />
        )}
      </Section>

      <Section title={`Bookings charged but not cleared (${stuckBookings.length})`}>
        {stuckBookings.length === 0 ? (
          <Empty>Nothing stuck.</Empty>
        ) : (
          <Table
            headers={["Booking", "Event", "Payment status", "Created"]}
            rows={stuckBookings.map((b) => [
              b.id,
              b.event_name ?? "—",
              b.payment_status ?? "—",
              b.created_at ? new Date(b.created_at).toLocaleDateString("en-GB") : "—",
            ])}
          />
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

function Table({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            {headers.map((h) => (
              <th key={h} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((row, i) => (
            <tr key={i} className="text-zinc-300">
              {row.map((cell, j) => (
                <td key={j} className="px-4 py-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
