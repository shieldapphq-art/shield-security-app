"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Lead = {
  id: string;
  segment: string;
  full_name: string;
  email: string;
  phone: string;
  organization_name?: string | null;
  source: string;
  status: string;
  admin_notes?: string | null;
  created_at: string;
};

const STATUS_FILTERS = ["new", "contacted", "converted", "dismissed", "all"] as const;
const SEGMENTS = ["all", "guard", "venue", "agency"] as const;

export function AdminWaitlistPanel() {
  const [status, setStatus] = useState<string>("new");
  const [segment, setSegment] = useState<string>("all");
  const [rows, setRows] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ status });
      if (segment !== "all") params.set("segment", segment);
      const res = await fetch(`/api/admin/waitlist?${params}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error || `Failed (${res.status})`);
        setRows([]);
        return;
      }
      setRows((await res.json()) as Lead[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [status, segment]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(nextStatus?: string) {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/waitlist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selected.id,
          status: nextStatus ?? selected.status,
          admin_notes: notes,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(body.error || "Update failed");
        return;
      }
      setSelected(null);
      setNotes("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen">
      <div className="fixed inset-0 -z-10">
        <div className="gradient-bg absolute inset-0" />
        <div className="mesh-gradient absolute inset-0 opacity-50" />
        <div className="grid-pattern absolute inset-0 opacity-20" />
      </div>

      <div className="p-6 max-w-7xl mx-auto">
        <div className="mb-6">
          <Link href="/admin" className="text-sm text-zinc-500 hover:text-shield-400">
            ← Admin
          </Link>
          <h1 className="text-3xl font-bold text-white mt-2">Waitlist</h1>
          <p className="text-zinc-400 mt-1">QR / launch leads — triage before they convert</p>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          {SEGMENTS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSegment(s)}
              className={`px-3 py-1.5 rounded-full text-sm capitalize ${
                segment === s
                  ? "bg-shield-500/30 text-shield-300"
                  : "bg-zinc-800/80 text-zinc-400"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mb-6">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`px-3 py-1.5 rounded-full text-sm capitalize ${
                status === s
                  ? "bg-shield-500/30 text-shield-300"
                  : "bg-zinc-800/80 text-zinc-400"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-300 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 glass rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-zinc-400 text-sm">Loading…</div>
            ) : rows.length === 0 ? (
              <div className="p-8 text-zinc-500 text-sm">No leads in this filter.</div>
            ) : (
              <ul className="divide-y divide-zinc-800">
                {rows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(row);
                        setNotes(row.admin_notes || "");
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-zinc-800/50 ${
                        selected?.id === row.id ? "bg-zinc-800/70" : ""
                      }`}
                    >
                      <div className="flex justify-between gap-3">
                        <div>
                          <div className="text-white font-medium">{row.full_name}</div>
                          <div className="text-xs text-zinc-500 mt-0.5">
                            {row.segment}
                            {row.organization_name ? ` · ${row.organization_name}` : ""} ·{" "}
                            {row.email}
                          </div>
                        </div>
                        <span className="text-xs text-zinc-400 capitalize">{row.status}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="lg:col-span-2 glass rounded-xl p-5">
            {!selected ? (
              <p className="text-zinc-500 text-sm">Select a lead.</p>
            ) : (
              <div className="space-y-4 text-sm">
                <h2 className="text-xl font-semibold text-white">{selected.full_name}</h2>
                <p className="text-zinc-300">{selected.email}</p>
                <p className="text-zinc-400">{selected.phone}</p>
                {selected.organization_name && (
                  <p className="text-zinc-400">{selected.organization_name}</p>
                )}
                <p className="text-xs text-zinc-500">
                  {selected.segment} · {selected.source} ·{" "}
                  {new Date(selected.created_at).toLocaleString("en-GB")}
                </p>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 p-3"
                  placeholder="Notes…"
                />
                <div className="flex flex-wrap gap-2">
                  {(["contacted", "converted", "dismissed", "new"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy}
                      onClick={() => void save(s)}
                      className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm capitalize disabled:opacity-50"
                    >
                      Mark {s}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void save()}
                    className="px-3 py-2 rounded-lg bg-shield-600/80 text-white text-sm disabled:opacity-50"
                  >
                    Save notes
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
