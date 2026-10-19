"use client";

/**
 * Booking paperwork — attach premade PDFs and send via DocuSign / Dropbox Sign.
 * Status only; does not block check-in.
 */

import { useCallback, useEffect, useState } from "react";
import { useSupabase } from "@/hooks/useSupabase";

type Provider = "dropbox_sign" | "docusign";

type DocRow = {
  id: string;
  title: string;
  file_name: string;
  created_at: string;
};

type SigRow = {
  id: string;
  booking_document_id: string;
  personnel_id: string | null;
  provider: Provider;
  status: string;
  signer_name: string;
  signer_email: string;
  sent_at: string | null;
  completed_at: string | null;
  last_error: string | null;
};

type GuardRow = {
  shiftId: string;
  personnelId: string;
  displayName: string;
  email: string | null;
  role: string | null;
  status: string;
};

export function BookingPaperwork({ bookingId }: { bookingId: string }) {
  const supabase = useSupabase();
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [requests, setRequests] = useState<SigRow[]>([]);
  const [guards, setGuards] = useState<GuardRow[]>([]);
  const [providers, setProviders] = useState({ dropbox_sign: false, docusign: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [sendDocId, setSendDocId] = useState<string>("");
  const [sendGuardId, setSendGuardId] = useState<string>("");
  const [sendProvider, setSendProvider] = useState<Provider>("dropbox_sign");

  const authHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("Not signed in");
    return {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    };
  }, [supabase]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/bookings/${bookingId}/paperwork`, { headers });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load paperwork");
      setDocs(body.documents ?? []);
      setRequests(body.signatureRequests ?? []);
      setGuards(body.placedGuards ?? []);
      setProviders(body.providers ?? { dropbox_sign: false, docusign: false });
      if (body.providers?.docusign && !body.providers?.dropbox_sign) {
        setSendProvider("docusign");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [authHeaders, bookingId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onUpload = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");

      const path = `${user.id}/${bookingId}/${Date.now()}-${file.name}`;
      const { error: upErr } = await supabase.storage
        .from("booking-paperwork")
        .upload(path, file, {
          contentType: file.type || "application/pdf",
          upsert: false,
        });
      if (upErr) throw new Error(upErr.message);

      const headers = await authHeaders();
      const res = await fetch(`/api/bookings/${bookingId}/paperwork`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: title.trim() || file.name.replace(/\.pdf$/i, ""),
          fileName: file.name,
          filePath: path,
          mimeType: file.type || "application/pdf",
          fileSize: file.size,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Upload failed");
      setTitle("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const onSend = async () => {
    if (!sendDocId || !sendGuardId) {
      setError("Pick a document and a placed guard.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/bookings/${bookingId}/paperwork/send`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          documentId: sendDocId,
          personnelId: sendGuardId,
          provider: sendProvider,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Send failed");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed");
    } finally {
      setBusy(false);
    }
  };

  const statusColor = (s: string) => {
    switch (s) {
      case "signed":
        return "text-emerald-400";
      case "sent":
      case "viewed":
        return "text-sky-400";
      case "declined":
      case "voided":
      case "error":
        return "text-red-400";
      default:
        return "text-zinc-400";
    }
  };

  return (
    <div className="glass rounded-xl p-5 border border-zinc-700/50 space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-white">Compliance paperwork</h3>
        <p className="text-sm text-zinc-400 mt-1">
          Attach premade PDFs and send them for signature with DocuSign or Dropbox
          Sign. Check-in is never blocked — this is status tracking only.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          <div className="space-y-2">
            <label className="block text-xs text-zinc-500">Document title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Site NDA"
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 text-sm px-3 py-2"
            />
            <label className="inline-flex items-center gap-2 text-sm text-shield-400 cursor-pointer">
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                className="hidden"
                disabled={busy}
                onChange={(e) => void onUpload(e.target.files?.[0] ?? null)}
              />
              {busy ? "Working…" : "+ Upload PDF"}
            </label>
          </div>

          <div>
            <h4 className="text-sm font-medium text-zinc-300 mb-2">Attached</h4>
            {docs.length === 0 ? (
              <p className="text-xs text-zinc-500">No documents yet.</p>
            ) : (
              <ul className="space-y-1 text-sm text-zinc-200">
                {docs.map((d) => (
                  <li key={d.id} className="flex justify-between gap-2">
                    <span>
                      {d.title}{" "}
                      <span className="text-zinc-500 text-xs">({d.file_name})</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-zinc-800 pt-4 space-y-2">
            <h4 className="text-sm font-medium text-zinc-300">Send for signature</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={sendDocId}
                onChange={(e) => setSendDocId(e.target.value)}
                className="rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 px-2 py-2"
              >
                <option value="">Document…</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              <select
                value={sendGuardId}
                onChange={(e) => setSendGuardId(e.target.value)}
                className="rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 px-2 py-2"
              >
                <option value="">Placed guard…</option>
                {guards.map((g) => (
                  <option key={g.personnelId + g.shiftId} value={g.personnelId}>
                    {g.displayName}
                    {g.email ? ` · ${g.email}` : " · no email"}
                  </option>
                ))}
              </select>
              <select
                value={sendProvider}
                onChange={(e) => setSendProvider(e.target.value as Provider)}
                className="rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 px-2 py-2"
              >
                <option value="dropbox_sign" disabled={!providers.dropbox_sign}>
                  Dropbox Sign{!providers.dropbox_sign ? " (not configured)" : ""}
                </option>
                <option value="docusign" disabled={!providers.docusign}>
                  DocuSign{!providers.docusign ? " (not configured)" : ""}
                </option>
              </select>
            </div>
            <button
              type="button"
              disabled={busy || (!providers.dropbox_sign && !providers.docusign)}
              onClick={() => void onSend()}
              className="px-3 py-2 rounded-lg bg-shield-600/80 hover:bg-shield-500 text-white text-sm disabled:opacity-40"
            >
              Send signature request
            </button>
            {!providers.dropbox_sign && !providers.docusign && (
              <p className="text-xs text-amber-400/90">
                Add DROPBOX_SIGN_API_KEY and/or DOCUSIGN_* keys to the server env to
                enable sending.
              </p>
            )}
          </div>

          <div>
            <h4 className="text-sm font-medium text-zinc-300 mb-2">Signature status</h4>
            {requests.length === 0 ? (
              <p className="text-xs text-zinc-500">No signature requests yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {requests.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-zinc-800 rounded-lg px-3 py-2"
                  >
                    <div>
                      <div className="text-zinc-200">
                        {r.signer_name}{" "}
                        <span className="text-zinc-500 text-xs">{r.signer_email}</span>
                      </div>
                      <div className="text-xs text-zinc-500">
                        {r.provider === "docusign" ? "DocuSign" : "Dropbox Sign"}
                        {r.last_error ? ` · ${r.last_error}` : ""}
                      </div>
                    </div>
                    <span className={`text-xs capitalize font-medium ${statusColor(r.status)}`}>
                      {r.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
