"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import {
  fetchShiftGpsAudit,
  getAgencyIdForUser,
  type ShiftGpsAudit,
} from "@/lib/agency/gpsTrackingQueries";
import {
  buildGeofenceEventsCsv,
  buildRawGpsCsv,
  downloadCsv,
  enrichPoints,
  formatDuration,
  summarizeAudit,
  type EnrichedGpsPoint,
} from "@/lib/agency/gpsShiftAudit";
import { GpsTimeline } from "@/components/agency/GpsTimeline";

const GpsTrailPlayer = dynamic(
  () => import("@/components/agency/GpsTrailPlayer").then((m) => m.GpsTrailPlayer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-zinc-900/50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-shield-500 border-t-transparent" />
      </div>
    ),
  },
);

const PAGE_SIZE = 100;

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function StatCard({
  value,
  label,
  tone = "default",
}: {
  value: string;
  label: string;
  tone?: "default" | "good" | "bad" | "info";
}) {
  const toneClass =
    tone === "good"
      ? "text-emerald-400"
      : tone === "bad"
        ? "text-rose-400"
        : tone === "info"
          ? "text-sky-400"
          : "text-white";
  return (
    <div className="glass rounded-xl p-4">
      <p className={`text-2xl font-semibold ${toneClass}`}>{value}</p>
      <p className="mt-0.5 text-xs text-zinc-400">{label}</p>
    </div>
  );
}

function GeofenceChip({ mode, distance }: { mode: string | null; distance: number | null }) {
  if (!mode || mode === "none") {
    return <span className="text-xs text-zinc-500">No geofence configured</span>;
  }
  const inside = distance != null && distance <= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        inside ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"
      }`}
    >
      {mode === "polygon" ? "Boundary" : "Radius"} ·{" "}
      {distance != null ? (inside ? "inside" : `${distance}m out`) : "recorded"}
    </span>
  );
}

export default function ShiftAuditPage() {
  const params = useParams<{ shiftId: string }>();
  const shiftId = params?.shiftId as string;

  const [audit, setAudit] = useState<ShiftGpsAudit | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"pings" | "events" | "stops">("pings");
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    if (!shiftId) return;
    setIsLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError("Not signed in.");
        return;
      }
      const agencyId = await getAgencyIdForUser(supabase, user.id);
      if (!agencyId) {
        setError("No agency profile found for this account.");
        return;
      }
      const result = await fetchShiftGpsAudit(supabase, agencyId, shiftId);
      if (!result) {
        setError("Shift not found, or it doesn't belong to your agency.");
        return;
      }
      setAudit(result);
    } catch (e) {
      console.error("Shift audit load failed:", e);
      setError("Failed to load shift audit.");
    } finally {
      setIsLoading(false);
    }
  }, [shiftId]);

  useEffect(() => {
    void load();
  }, [load]);

  const enriched: EnrichedGpsPoint[] = useMemo(
    () => (audit ? enrichPoints(audit.points, audit.site) : []),
    [audit],
  );

  const summary = useMemo(
    () => (audit ? summarizeAudit(enriched, audit.events, audit.site) : null),
    [audit, enriched],
  );

  const pageCount = Math.max(1, Math.ceil(enriched.length / PAGE_SIZE));
  const pagePoints = useMemo(
    () => enriched.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE),
    [enriched, page],
  );

  const exportRaw = () => {
    if (!audit) return;
    const stamp = new Date(audit.meta.scheduledStart ?? Date.now())
      .toISOString()
      .slice(0, 10);
    downloadCsv(
      `shift-${shiftId.slice(0, 8)}-gps-${stamp}.csv`,
      buildRawGpsCsv(enriched),
    );
  };

  const exportEvents = () => {
    if (!audit) return;
    downloadCsv(
      `shift-${shiftId.slice(0, 8)}-geofence-events.csv`,
      buildGeofenceEventsCsv(audit.events),
    );
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-shield-500 border-t-transparent" />
      </div>
    );
  }

  if (error || !audit || !summary) {
    return (
      <div className="px-4 py-6 sm:px-6">
        <Link
          href="/d/agency/tracking"
          className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-400 transition hover:text-white"
        >
          ← Back to GPS History
        </Link>
        <div className="glass rounded-2xl p-8 text-center">
          <p className="text-sm text-zinc-400">{error ?? "No audit data."}</p>
        </div>
      </div>
    );
  }

  const { meta } = audit;

  return (
    <div className="px-4 py-6 sm:px-6">
      <Link
        href="/d/agency/tracking"
        className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-400 transition hover:text-white"
      >
        ← Back to GPS History
      </Link>

      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold text-white">
            {meta.guardName}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {meta.eventName}
            {meta.siteLabel ? ` · ${meta.siteLabel}` : ""}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {fmtDateTime(meta.scheduledStart)} → {fmtDateTime(meta.scheduledEnd)} ·{" "}
            <span className="capitalize">{meta.status.replace(/_/g, " ")}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportRaw}
            className="inline-flex items-center gap-2 rounded-lg bg-shield-500/20 px-3 py-2 text-sm font-medium text-shield-300 transition hover:bg-shield-500/30"
          >
            ↓ Export raw GPS CSV
          </button>
          <button
            type="button"
            onClick={exportEvents}
            disabled={audit.events.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ↓ Geofence events CSV
          </button>
        </div>
      </div>

      {/* Coverage strip */}
      <div className="mb-6 grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard value={String(summary.totalPoints)} label="GPS pings" tone="info" />
        <StatCard
          value={summary.insidePct != null ? `${summary.insidePct}%` : "—"}
          label="Time on-site"
          tone="good"
        />
        <StatCard
          value={formatDuration(summary.outsideSeconds)}
          label="Time outside"
          tone={summary.outsideSeconds > 0 ? "bad" : "default"}
        />
        <StatCard value={String(summary.enterCount)} label="Entries" />
        <StatCard value={String(summary.exitCount)} label="Exits" />
        <StatCard
          value={summary.firstSeen ? fmtTime(summary.firstSeen) : "—"}
          label="First fix"
        />
      </div>

      {/* Check-in / out audit */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="glass rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Check-in</p>
          <p className="mt-1 text-sm text-white">{fmtDateTime(meta.checkInAt)}</p>
          <div className="mt-2">
            <GeofenceChip mode={meta.checkInGeofenceMode} distance={meta.checkInDistanceM} />
          </div>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Check-out</p>
          <p className="mt-1 text-sm text-white">{fmtDateTime(meta.checkOutAt)}</p>
          <div className="mt-2">
            <GeofenceChip mode={meta.checkOutGeofenceMode} distance={meta.checkOutDistanceM} />
          </div>
        </div>
      </div>

      {/* Trail player */}
      <div className="glass mb-6 overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.06] p-4">
          <div>
            <h2 className="font-medium text-white">Trail playback</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Press play to replay the shift. Green = inside the site zone, red = outside.
            </p>
          </div>
        </div>
        <GpsTrailPlayer
          points={enriched}
          events={audit.events}
          sitePolygon={audit.sitePolygon}
          siteCenter={audit.site.center}
          radiusMeters={audit.site.radiusMeters}
          className="aspect-[16/10] w-full"
        />
      </div>

      {/* Evidence tabs */}
      <div className="glass overflow-hidden rounded-2xl">
        <div className="flex items-center gap-1 border-b border-white/[0.06] p-2">
          {(
            [
              ["pings", `All pings (${enriched.length})`],
              ["events", `Geofence events (${audit.events.length})`],
              ["stops", "Stops"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === key
                  ? "bg-shield-500/20 text-shield-300"
                  : "text-zinc-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "pings" && (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-zinc-500">
                  <tr className="border-b border-white/[0.06]">
                    <th className="px-4 py-2 font-medium">Time</th>
                    <th className="px-4 py-2 font-medium">Latitude</th>
                    <th className="px-4 py-2 font-medium">Longitude</th>
                    <th className="px-4 py-2 font-medium">Accuracy</th>
                    <th className="px-4 py-2 font-medium">Zone</th>
                  </tr>
                </thead>
                <tbody>
                  {pagePoints.map((p) => (
                    <tr key={p.id} className="border-b border-white/[0.04]">
                      <td className="whitespace-nowrap px-4 py-2 text-zinc-300">
                        {fmtTime(p.recorded_at)}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-zinc-400">
                        {p.lat.toFixed(6)}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-zinc-400">
                        {p.lng.toFixed(6)}
                      </td>
                      <td className="px-4 py-2 text-zinc-500">
                        {p.accuracy != null ? `±${Math.round(p.accuracy)}m` : "—"}
                      </td>
                      <td className="px-4 py-2">
                        {p.insideGeofence == null ? (
                          <span className="text-xs text-zinc-500">—</span>
                        ) : p.insideGeofence ? (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">
                            Inside
                          </span>
                        ) : (
                          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-xs text-rose-300">
                            Outside{p.distanceMeters != null ? ` · ${p.distanceMeters}m` : ""}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {pagePoints.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-zinc-500">
                        No GPS pings for this shift.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && (
              <div className="flex items-center justify-between border-t border-white/[0.06] p-3 text-sm">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="rounded-lg bg-white/5 px-3 py-1.5 text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-zinc-500">
                  Page {page + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={page >= pageCount - 1}
                  className="rounded-lg bg-white/5 px-3 py-1.5 text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "events" && (
          <div className="divide-y divide-white/[0.04]">
            {audit.events.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500">
                No geofence enter/exit events recorded for this shift.
              </div>
            ) : (
              audit.events.map((e) => (
                <div key={e.id} className="flex items-center justify-between px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                        e.event_type === "enter"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {e.event_type === "enter" ? "IN" : "EX"}
                    </span>
                    <div>
                      <p className="text-sm text-white capitalize">
                        {e.event_type === "enter" ? "Entered site zone" : "Left site zone"}
                      </p>
                      <p className="font-mono text-xs text-zinc-500">
                        {e.lat.toFixed(5)}, {e.lng.toFixed(5)}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-400">{fmtDateTime(e.occurred_at)}</p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "stops" && (
          <GpsTimeline logs={audit.points} guardName={meta.guardName} dateFilter="shift" />
        )}
      </div>
    </div>
  );
}
