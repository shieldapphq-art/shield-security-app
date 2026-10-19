"use client";

/**
 * Per-booking readiness checklist for venues.
 *
 * Answers one question at a glance: "is this booking ready for the night?"
 * Pulls together the signals that were previously scattered across the page —
 * billing, staff fill, on-site pin/geofence, paperwork — and links straight
 * into Live and Mission Control for the night-of.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSupabase } from "@/hooks/useSupabase";
import type { BookingWithShifts, GeoJsonPolygon } from "@/lib/database.types";

type ItemState = "done" | "pending" | "info";

interface ReadinessItem {
  key: string;
  label: string;
  detail: string;
  state: ItemState;
  href?: string;
  hrefLabel?: string;
}

function StateIcon({ state }: { state: ItemState }) {
  if (state === "done") {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
        </svg>
      </span>
    );
  }
  if (state === "pending") {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01" />
        </svg>
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-zinc-400">
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </span>
  );
}

export function BookingReadiness({
  booking,
  basePath,
}: {
  booking: BookingWithShifts;
  basePath: string;
}) {
  const supabase = useSupabase();
  const [paperwork, setPaperwork] = useState<{
    docs: number;
    sent: number;
    signed: number;
  } | null>(null);

  const loadPaperwork = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch(`/api/bookings/${booking.id}/paperwork`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) return;
      const body = await res.json();
      const requests: Array<{ status: string }> = body.signatureRequests ?? [];
      setPaperwork({
        docs: (body.documents ?? []).length,
        sent: requests.length,
        signed: requests.filter((r) => r.status === "signed").length,
      });
    } catch {
      // Non-fatal: readiness still renders the other rows.
    }
  }, [supabase, booking.id]);

  useEffect(() => {
    void loadPaperwork();
  }, [loadPaperwork]);

  const shifts = booking.shifts ?? [];
  const totalStaff = shifts.length;
  const filledStaff = shifts.filter((s) =>
    ["accepted", "checked_in", "checked_out"].includes(s.status),
  ).length;

  const paymentStatus = (booking as { payment_status?: string | null }).payment_status ?? "unpaid";
  const paidUpfront = paymentStatus === "paid" || paymentStatus === "authorized";

  const siteLat = (booking as { site_latitude?: number | null }).site_latitude ?? null;
  const siteLng = (booking as { site_longitude?: number | null }).site_longitude ?? null;
  const siteReady = siteLat != null && siteLng != null;
  const geofenceSet =
    (booking as { site_geofence_polygon?: GeoJsonPolygon | null }).site_geofence_polygon != null;

  const cancelled = booking.status === "cancelled";

  const items: ReadinessItem[] = [];

  // 1. Billing — card venues pay up front; invoice_dd venues settle weekly.
  items.push(
    paidUpfront
      ? {
          key: "billing",
          label: "Payment secured",
          detail: paymentStatus === "authorized" ? "Card authorised — captured after the shift." : "Paid in full.",
          state: "done",
        }
      : {
          key: "billing",
          label: "Billed on weekly invoice",
          detail: "No card charge now. Make sure Direct Debit is set up so we can collect.",
          state: "info",
          href: `${basePath}/settings`,
          hrefLabel: "Billing settings",
        },
  );

  // 2. Staff fill.
  items.push({
    key: "staff",
    label:
      totalStaff === 0
        ? "Add staff to this booking"
        : `Staff booked (${filledStaff}/${totalStaff})`,
    detail:
      totalStaff === 0
        ? "No roles on this booking yet."
        : filledStaff >= totalStaff
          ? "Every role is covered."
          : `${totalStaff - filledStaff} role${totalStaff - filledStaff === 1 ? "" : "s"} still to fill.`,
    state: totalStaff > 0 && filledStaff >= totalStaff ? "done" : "pending",
    href: totalStaff > 0 && filledStaff >= totalStaff ? undefined : `${basePath}/find-staff`,
    hrefLabel: "Find staff",
  });

  // 3. On-site pin / geofence.
  items.push({
    key: "site",
    label: siteReady ? "Check-in location set" : "Set the check-in location",
    detail: siteReady
      ? geofenceSet
        ? "Map pin and on-site geofence are ready for check-ins."
        : "Map pin set. Add a geofence below for tighter on-site check-ins."
      : "Guards need a map pin to check in on arrival.",
    state: siteReady ? "done" : "pending",
  });

  // 4. Paperwork — optional, never blocks check-in.
  if (paperwork) {
    items.push({
      key: "paperwork",
      label:
        paperwork.sent === 0
          ? "Compliance paperwork (optional)"
          : `Paperwork sent (${paperwork.signed}/${paperwork.sent} signed)`,
      detail:
        paperwork.sent === 0
          ? "Send NDAs or briefings for signature if this site needs them."
          : paperwork.signed >= paperwork.sent
            ? "All sent documents are signed."
            : "Waiting on signatures.",
      state: paperwork.sent === 0 ? "info" : paperwork.signed >= paperwork.sent ? "done" : "pending",
    });
  }

  const requiredDone =
    totalStaff > 0 && filledStaff >= totalStaff && siteReady && !cancelled;
  const pendingCount = items.filter((i) => i.state === "pending").length;

  const summary = cancelled
    ? "This booking is cancelled."
    : requiredDone
      ? "Ready for the night — staff booked and check-in location set."
      : `${pendingCount} thing${pendingCount === 1 ? "" : "s"} left before you're ready.`;

  return (
    <div className="glass rounded-xl p-4 border border-white/[0.06]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Booking readiness</h2>
          <p className={`text-sm ${requiredDone && !cancelled ? "text-emerald-400" : "text-zinc-400"}`}>
            {summary}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link
            href={`${basePath}/live`}
            className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1]"
          >
            Live
          </Link>
          <Link
            href={`${basePath}/mission-control`}
            className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1]"
          >
            Mission Control
          </Link>
        </div>
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.key} className="flex items-start gap-3">
            <StateIcon state={item.state} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="text-sm font-medium text-white">{item.label}</span>
                {item.href && item.state !== "done" && (
                  <Link href={item.href} className="text-xs font-medium text-shield-400 hover:text-shield-300">
                    {item.hrefLabel ?? "Open"} →
                  </Link>
                )}
              </div>
              <p className="text-xs text-zinc-500">{item.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
