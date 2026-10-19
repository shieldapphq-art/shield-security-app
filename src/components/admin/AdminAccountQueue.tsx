"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { AccountReviewType } from "@/lib/accountReview";

type IdentityDoc = {
  id: string;
  document_type: string;
  title?: string | null;
  file_url: string;
  file_name?: string | null;
};

type AccountRow = {
  id: string;
  name?: string;
  display_name?: string;
  contact_name?: string | null;
  contact_email?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  postcode?: string | null;
  address_line1?: string | null;
  registration_number?: string | null;
  companies_house_number?: string | null;
  type?: string | null;
  sia_license_number?: string | null;
  sia_expiry_date?: string | null;
  sia_verified?: boolean;
  verification_status?: string | null;
  intro_video_status?: string | null;
  review_status: string;
  review_notes?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
  is_verified?: boolean;
  is_active?: boolean;
  shield_score?: number | null;
  identity_docs?: IdentityDoc[];
};

const STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: "pending", label: "Pending" },
  { id: "flagged", label: "Flagged" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "all", label: "All" },
];

function statusColor(status: string) {
  switch (status) {
    case "approved":
      return "text-emerald-400 bg-emerald-500/15";
    case "rejected":
      return "text-red-400 bg-red-500/15";
    case "flagged":
      return "text-amber-400 bg-amber-500/15";
    default:
      return "text-sky-400 bg-sky-500/15";
  }
}

export function AdminAccountQueue({
  type,
  title,
  subtitle,
}: {
  type: AccountReviewType;
  title: string;
  subtitle: string;
}) {
  const [status, setStatus] = useState("pending");
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AccountRow | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/accounts?type=${type}&status=${status}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error || `Failed (${res.status})`);
        setRows([]);
        return;
      }
      const data = (await res.json()) as AccountRow[];
      setRows(data);
      if (selected) {
        setSelected(data.find((r) => r.id === selected.id) ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [type, status, selected?.id]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on filter only
  }, [type, status]);

  async function decide(action: "approve" | "reject" | "flag") {
    if (!selected) return;
    if ((action === "reject" || action === "flag") && !notes.trim()) {
      alert("Add a reason / notes before rejecting or flagging.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, id: selected.id, action, notes }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(body.error || "Action failed");
        return;
      }
      setNotes("");
      setSelected(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const label = (row: AccountRow) =>
    row.name || row.display_name || "Untitled";

  return (
    <div className="relative min-h-screen">
      <div className="fixed inset-0 -z-10">
        <div className="gradient-bg absolute inset-0" />
        <div className="mesh-gradient absolute inset-0 opacity-50" />
        <div className="grid-pattern absolute inset-0 opacity-20" />
      </div>

      <div className="p-6 max-w-7xl mx-auto">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/admin" className="text-sm text-zinc-500 hover:text-shield-400">
              ← Admin
            </Link>
            <h1 className="text-3xl font-bold text-white mt-2">{title}</h1>
            <p className="text-zinc-400 mt-1">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-2 rounded-lg bg-zinc-800 text-zinc-200 text-sm hover:bg-zinc-700"
          >
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatus(f.id)}
              className={`px-3 py-1.5 rounded-full text-sm ${
                status === f.id
                  ? "bg-shield-500/30 text-shield-300"
                  : "bg-zinc-800/80 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {f.label}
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
              <div className="p-8 text-zinc-500 text-sm">No accounts in this filter.</div>
            ) : (
              <ul className="divide-y divide-zinc-800">
                {rows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(row);
                        setNotes(row.review_notes || "");
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-zinc-800/50 transition ${
                        selected?.id === row.id ? "bg-zinc-800/70" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-white font-medium">{label(row)}</div>
                          <div className="text-xs text-zinc-500 mt-0.5">
                            {[
                              type !== "personnel" ? row.contact_name : null,
                              row.contact_email || row.email,
                              row.city,
                              row.phone,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "No contact details"}
                          </div>
                        </div>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full capitalize ${statusColor(
                            row.review_status,
                          )}`}
                        >
                          {row.review_status}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="lg:col-span-2 glass rounded-xl p-5">
            {!selected ? (
              <p className="text-zinc-500 text-sm">Select an account to review.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-semibold text-white">{label(selected)}</h2>
                  <p className="text-xs text-zinc-500 mt-1 font-mono">{selected.id}</p>
                </div>

                <dl className="space-y-2 text-sm">
                  {(type === "agency" || type === "venue") && (
                    <Field
                      label="Full name"
                      value={selected.contact_name || selected.display_name}
                    />
                  )}
                  <Field label="Email" value={selected.contact_email || selected.email} />
                  <Field label="Phone" value={selected.phone} />
                  <Field
                    label="Address"
                    value={[selected.address_line1, selected.city, selected.postcode]
                      .filter(Boolean)
                      .join(", ")}
                  />
                  {type === "agency" && (
                    <Field label="Companies House / reg" value={selected.registration_number} />
                  )}
                  {type === "venue" && (
                    <>
                      <Field label="Venue type" value={selected.type} />
                      <Field label="Companies House" value={selected.companies_house_number} />
                    </>
                  )}
                  {type === "personnel" && (
                    <>
                      <Field label="SIA licence" value={selected.sia_license_number} />
                      <Field label="SIA expiry" value={selected.sia_expiry_date} />
                      <Field
                        label="SIA verified"
                        value={selected.sia_verified ? "Yes" : "No"}
                      />
                      <Field label="KYC status" value={selected.verification_status} />
                      <Field label="Intro video" value={selected.intro_video_status} />
                      <Field
                        label="Shield score"
                        value={
                          selected.shield_score != null ? String(selected.shield_score) : null
                        }
                      />
                    </>
                  )}
                  <Field
                    label="Signed up"
                    value={
                      selected.created_at
                        ? new Date(selected.created_at).toLocaleString("en-GB")
                        : null
                    }
                  />
                  <Field label="Current notes" value={selected.review_notes} />
                </dl>

                <div>
                  <h3 className="text-sm font-medium text-zinc-300 mb-2">Photo ID</h3>
                  {(selected.identity_docs?.length ?? 0) === 0 ? (
                    <p className="text-xs text-amber-400/90">No passport or driving licence uploaded yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {selected.identity_docs!.map((doc) => (
                        <li key={doc.id}>
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-shield-400 hover:text-shield-300 break-all"
                          >
                            {doc.title ||
                              (doc.document_type === "passport"
                                ? "Passport"
                                : "Driving licence")}
                            {doc.file_name ? ` — ${doc.file_name}` : ""}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {type === "personnel" && (
                  <Link
                    href="/admin/verifications"
                    className="inline-block text-sm text-shield-400 hover:text-shield-300"
                  >
                    Open document KYC queue →
                  </Link>
                )}

                <div>
                  <label className="block text-xs text-zinc-500 mb-1">
                    Review notes {selected.review_status !== "approved" ? "(required to reject/flag)" : ""}
                  </label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 text-sm p-3"
                    placeholder="Why approve, decline, or flag…"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decide("approve")}
                    className="px-3 py-2 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white text-sm disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decide("flag")}
                    className="px-3 py-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-white text-sm disabled:opacity-50"
                  >
                    Flag
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decide("reject")}
                    className="px-3 py-2 rounded-lg bg-red-600/80 hover:bg-red-500 text-white text-sm disabled:opacity-50"
                  >
                    Reject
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

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex gap-3">
      <dt className="w-32 shrink-0 text-zinc-500">{label}</dt>
      <dd className="text-zinc-200 break-all">{value?.trim() || "—"}</dd>
    </div>
  );
}
