"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Action = "send" | "collect" | "mark_paid" | "void";

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/invoices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Action failed");
  return data;
}

export function InvoiceRowActions({
  invoiceId,
  status,
}: {
  invoiceId: string;
  status: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (action: Action) => {
    if (action === "void" && !confirm("Void this invoice? Its shifts will be freed to re-invoice.")) return;
    setBusy(action);
    setErr(null);
    try {
      await post({ action, invoice_id: invoiceId });
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  };

  const isFinal = status === "paid" || status === "void";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "draft" && (
        <Btn onClick={() => run("send")} busy={busy === "send"}>
          Send
        </Btn>
      )}
      {(status === "sent" || status === "overdue") && (
        <Btn onClick={() => run("send")} busy={busy === "send"}>
          Resend
        </Btn>
      )}
      {(status === "sent" || status === "overdue") && (
        <Btn onClick={() => run("collect")} busy={busy === "collect"}>
          Collect DD
        </Btn>
      )}
      {!isFinal && (
        <Btn onClick={() => run("mark_paid")} busy={busy === "mark_paid"} tone="emerald">
          Mark paid
        </Btn>
      )}
      {!isFinal && (
        <Btn onClick={() => run("void")} busy={busy === "void"} tone="red">
          Void
        </Btn>
      )}
      {err && <span className="text-xs text-red-400">{err}</span>}
    </div>
  );
}

export function GenerateForVenue({
  venueId,
  disabled,
}: {
  venueId: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      await post({ action: "generate", venue_id: venueId, send: true });
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Btn onClick={run} busy={busy} disabled={disabled} tone="emerald">
        Generate &amp; send
      </Btn>
      {err && <span className="text-xs text-red-400">{err}</span>}
    </div>
  );
}

function Btn({
  children,
  onClick,
  busy,
  disabled,
  tone = "zinc",
}: {
  children: React.ReactNode;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  tone?: "zinc" | "emerald" | "red";
}) {
  const tones: Record<string, string> = {
    zinc: "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10",
    emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20",
    red: "border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20",
  };
  return (
    <button
      onClick={onClick}
      disabled={busy || disabled}
      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${tones[tone]}`}
    >
      {busy ? "…" : children}
    </button>
  );
}
