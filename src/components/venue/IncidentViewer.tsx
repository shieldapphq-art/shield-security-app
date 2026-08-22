"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { getUserMessage } from "@/lib/error-handler";
import { downloadCsv } from "@/lib/agency/financialExports";
import { requestIncidentReport } from "@/lib/shifts/requestIncidentReport";
import { shiftHasRecordedWork } from "@/lib/shifts/shiftPay";
import {
  generateIncidentReportPDF,
  generatePostShiftSummaryPDF,
} from "@/lib/exports/pdf-generator";

type Incident = {
  id: string;
  reference: string;
  eventName: string;
  eventDate: string;
  reportedBy: string;
  reportedAt: string;
  occurredAt: string;
  type: "ejection" | "medical" | "theft" | "assault" | "disturbance" | "other";
  severity: "low" | "medium" | "high" | "critical";
  location: string;
  description: string;
  actionsTaken: string;
  witnessCount?: number;
  policeInvolved: boolean;
  policeReference?: string;
  acknowledged: boolean;
};

const incidentTypeLabels: Record<Incident["type"], string> = {
  ejection: "🚪 Ejection",
  medical: "🏥 Medical",
  theft: "💰 Theft",
  assault: "👊 Assault",
  disturbance: "🔊 Disturbance",
  other: "📋 Other",
};

const severityColors: Record<Incident["severity"], string> = {
  low: "bg-blue-500/20 text-blue-400",
  medium: "bg-amber-500/20 text-amber-400",
  high: "bg-orange-500/20 text-orange-400",
  critical: "bg-red-500/20 text-red-400",
};

/** A worked shift with no report in yet, so it can be chased from here. */
type PendingReportShift = {
  id: string;
  bookingId: string | null;
  venueId: string | null;
  eventName: string;
  date: string;
  staffName: string;
  requested: boolean;
};

type PostShiftSummary = {
  id: string;
  created_at: string;
  personnel_name: string;
  total_incidents: number;
  summary_text: string | null;
  shift_notes: string | null;
  voice_transcript: string | null;
  notable_events: string[] | null;
  ejections_count: number;
  medical_count: number;
  disturbances_count: number;
  event_name: string;
  event_date: string;
};

/**
 * "venue" scopes to the signed-in venue's own site; "agency" scopes to shifts
 * the agency is responsible for, which RLS enforces (see migration 0082).
 */
export type IncidentScope = "venue" | "agency";

export function IncidentViewer({ scope = "venue" }: { scope?: IncidentScope } = {}) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [summaries, setSummaries] = useState<PostShiftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [noProfile, setNoProfile] = useState(false);
  const [filter, setFilter] = useState<"all" | Incident["type"]>("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | Incident["severity"]>("all");
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [selectedSummary, setSelectedSummary] = useState<PostShiftSummary | null>(null);
  const [viewMode, setViewMode] = useState<"incidents" | "summaries" | "requests">("summaries");
  const [acknowledging, setAcknowledging] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingShifts, setPendingShifts] = useState<PendingReportShift[]>([]);
  const [requestingShiftId, setRequestingShiftId] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      const supabase = createClient();

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Venues filter explicitly by their own site. Agencies rely on the RLS
      // policy in 0082, which scopes rows to shifts the agency owns — there is
      // no single column to filter on, since ownership can come via the shift
      // or via its booking.
      let venueId: string | null = null;
      if (scope === "venue") {
        const { data: venue } = await supabase
          .from("venues")
          .select("id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (!venue) {
          setNoProfile(true);
          setLoading(false);
          return;
        }
        venueId = venue.id;
      } else {
        const { data: agency } = await supabase
          .from("agencies")
          .select("id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (!agency) {
          setNoProfile(true);
          setLoading(false);
          return;
        }
      }

      let summariesQuery = supabase
        .from("post_shift_summaries")
        .select(`
          *,
          personnel:personnel_id(display_name),
          shift:shift_id(
            booking:booking_id(event_name, event_date)
          )
        `)
        .order("created_at", { ascending: false });

      if (venueId) summariesQuery = summariesQuery.eq("venue_id", venueId);

      const { data: summariesData, error: summariesError } = await summariesQuery;

      if (!summariesError) {
        const transformedSummaries: PostShiftSummary[] = (summariesData || []).map((s: any) => ({
          id: s.id,
          created_at: s.created_at,
          personnel_name: s.personnel?.display_name || "Security Staff",
          total_incidents: s.total_incidents || 0,
          summary_text: s.summary_text,
          shift_notes: s.shift_notes,
          voice_transcript: s.voice_transcript,
          notable_events: s.notable_events,
          ejections_count: s.ejections_count || 0,
          medical_count: s.medical_count || 0,
          disturbances_count: s.disturbances_count || 0,
          event_name: s.shift?.booking?.event_name || "Shift Report",
          event_date: s.shift?.booking?.event_date || s.created_at?.split("T")[0],
        }));
        setSummaries(transformedSummaries);
      }

      // The event name, reporter and location all live on related rows, so they
      // are joined rather than hardcoded.
      let incidentsQuery = supabase
        .from("incidents")
        .select(`
          *,
          personnel:personnel_id(display_name),
          shift:shift_id(
            booking:booking_id(event_name, event_date, site_label, site_address_text)
          )
        `)
        .order("occurred_at", { ascending: false });

      if (venueId) incidentsQuery = incidentsQuery.eq("venue_id", venueId);

      const { data: incidentsData } = await incidentsQuery;

      const transformedIncidents: Incident[] = (incidentsData || []).map((inc: any) => {
        const booking = inc.shift?.booking;
        const timestamp = inc.occurred_at || inc.created_at;
        return {
          id: inc.id,
          reference: inc.id.slice(0, 8).toUpperCase(),
          eventName: booking?.event_name || "Shift",
          eventDate:
            booking?.event_date ||
            timestamp?.split("T")[0] ||
            new Date().toISOString().split("T")[0],
          reportedBy: inc.personnel?.display_name || "Security staff",
          reportedAt: timestamp
            ? new Date(timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
            : "Unknown",
          occurredAt: timestamp
            ? new Date(timestamp).toLocaleString("en-GB")
            : "Not recorded",
          type: inc.type || "other",
          severity: inc.severity || "medium",
          location: booking?.site_label || booking?.site_address_text || "Not recorded",
          description: inc.description || "No description provided",
          actionsTaken: inc.actions_taken || "See post-shift summary",
          witnessCount: inc.witness_count ?? undefined,
          policeInvolved: inc.police_involved || false,
          policeReference: inc.police_reference,
          acknowledged: inc.acknowledged ?? false,
        };
      });

      setIncidents(transformedIncidents);

      // Worked shifts still owing a report, so they can be chased from here
      // rather than only from the booking screen. RLS limits these to the
      // agency's own shifts.
      if (scope === "agency") {
        const { data: shiftRows } = await supabase
          .from("shifts")
          .select(`
            id,
            booking_id,
            status,
            actual_start,
            scheduled_start,
            incident_report_requested,
            personnel:personnel_id(display_name),
            booking:booking_id(event_name, event_date, venue_id)
          `)
          .not("personnel_id", "is", null)
          .not("incident_report_submitted", "is", true)
          .order("scheduled_start", { ascending: false });

        setPendingShifts(
          (shiftRows ?? [])
            .filter((row: any) =>
              shiftHasRecordedWork({ status: row.status, actual_start: row.actual_start }),
            )
            .map((row: any) => {
              const start = row.actual_start || row.scheduled_start;
              return {
                id: row.id,
                bookingId: row.booking_id ?? null,
                venueId: row.booking?.venue_id ?? null,
                eventName: row.booking?.event_name || "Shift",
                date: row.booking?.event_date || (start ? String(start).split("T")[0] : ""),
                staffName: row.personnel?.display_name || "Security staff",
                requested: Boolean(row.incident_report_requested),
              };
            }),
        );
      }

      setLoading(false);
    };

    fetchData();
  }, [scope]);

  const filteredIncidents = incidents.filter(inc => {
    const matchesType = filter === "all" || inc.type === filter;
    const matchesSeverity = severityFilter === "all" || inc.severity === severityFilter;
    return matchesType && matchesSeverity;
  });

  const stats = {
    total: incidents.length,
    summaries: summaries.length,
    awaitingReview: incidents.filter(i => !i.acknowledged).length,
    policeInvolved: incidents.filter(i => i.policeInvolved).length,
    noIncidentShifts: summaries.filter(s => s.total_incidents === 0).length,
  };

  const incidentsByType = Object.keys(incidentTypeLabels).map(type => ({
    type: type as Incident["type"],
    count: incidents.filter(i => i.type === type).length,
  }));

  const exportIncidentsCsv = () => {
    downloadCsv(
      `incidents-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Reference",
        "Occurred",
        "Event",
        "Type",
        "Severity",
        "Location",
        "Reported by",
        "Witnesses",
        "Police involved",
        "Police reference",
        "Reviewed",
        "Description",
        "Actions taken",
      ],
      filteredIncidents.map(i => [
        i.reference,
        i.occurredAt,
        i.eventName,
        i.type,
        i.severity,
        i.location,
        i.reportedBy,
        i.witnessCount != null ? String(i.witnessCount) : "",
        i.policeInvolved ? "Yes" : "No",
        i.policeReference ?? "",
        i.acknowledged ? "Yes" : "No",
        i.description,
        i.actionsTaken,
      ]),
    );
  };

  const acknowledgeIncident = async (incident: Incident) => {
    setActionError(null);
    setAcknowledging(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase
      .from("incidents")
      .update({
        acknowledged: true,
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: user?.id ?? null,
      })
      .eq("id", incident.id);

    setAcknowledging(false);

    if (error) {
      setActionError(getUserMessage(error));
      return;
    }

    setIncidents(prev =>
      prev.map(i => (i.id === incident.id ? { ...i, acknowledged: true } : i)),
    );
    setSelectedIncident(prev =>
      prev && prev.id === incident.id ? { ...prev, acknowledged: true } : prev,
    );
  };

  const requestReport = async (shift: PendingReportShift) => {
    setActionError(null);
    setRequestingShiftId(shift.id);
    try {
      await requestIncidentReport(createClient(), {
        shiftId: shift.id,
        bookingId: shift.bookingId,
        venueId: shift.venueId,
      });
      setPendingShifts(prev =>
        prev.map(s => (s.id === shift.id ? { ...s, requested: true } : s)),
      );
    } catch (error) {
      setActionError(getUserMessage(error));
    } finally {
      setRequestingShiftId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Incident Reports</h2>
            <p className="text-sm text-zinc-400">Loading incidents...</p>
          </div>
        </div>
        <div className="glass rounded-xl p-8 text-center">
          <div className="animate-spin w-8 h-8 border-2 border-shield-500 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-zinc-400">Loading incident reports...</p>
        </div>
      </div>
    );
  }

  if (noProfile) {
    return (
      <div className="glass rounded-xl p-8 text-center">
        <p className="text-white">
          {scope === "agency"
            ? "No agency profile is linked to this account."
            : "No venue profile is linked to this account."}
        </p>
        <p className="mt-2 text-sm text-zinc-400">
          Incident reports appear here once your profile is set up.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Incident Reports</h2>
          <p className="text-sm text-zinc-400">
            {scope === "agency"
              ? "Incidents and shift reports logged by your staff"
              : "Security-logged incidents at your venue"}
          </p>
        </div>
        <button
          type="button"
          onClick={exportIncidentsCsv}
          disabled={incidents.length === 0}
          className="glass rounded-lg px-4 py-2 text-sm text-white transition hover:bg-white/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          📥 Export CSV
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass rounded-xl p-4">
          <p className="text-sm text-zinc-400">Shift Reports</p>
          <p className="text-2xl font-bold text-white">{stats.summaries}</p>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-sm text-zinc-400">Total Incidents</p>
          <p className="text-2xl font-bold text-blue-400">{stats.total}</p>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-sm text-zinc-400">Awaiting Review</p>
          <p className={`text-2xl font-bold ${stats.awaitingReview > 0 ? "text-amber-400" : "text-emerald-400"}`}>
            {stats.awaitingReview}
          </p>
        </div>
        <div className="glass rounded-xl p-4">
          <p className="text-sm text-zinc-400">Police Involved</p>
          <p className="text-2xl font-bold text-red-400">{stats.policeInvolved}</p>
        </div>
      </div>

      {/* View Mode Toggle */}
      <div className="flex gap-2">
        <button
          onClick={() => setViewMode("summaries")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            viewMode === "summaries"
              ? "bg-shield-500 text-white"
              : "bg-white/5 text-zinc-400 hover:text-white"
          }`}
        >
          📋 Shift Reports ({summaries.length})
        </button>
        <button
          onClick={() => setViewMode("incidents")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            viewMode === "incidents"
              ? "bg-shield-500 text-white"
              : "bg-white/5 text-zinc-400 hover:text-white"
          }`}
        >
          ⚠️ Incidents ({incidents.length})
        </button>
        {scope === "agency" && (
          <button
            onClick={() => setViewMode("requests")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              viewMode === "requests"
                ? "bg-shield-500 text-white"
                : "bg-white/5 text-zinc-400 hover:text-white"
            }`}
          >
            📨 Awaiting Reports ({pendingShifts.length})
          </button>
        )}
      </div>

      {/* Worked shifts with no report in yet */}
      {viewMode === "requests" && (
        <div className="space-y-3">
          {actionError && (
            <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {actionError}
            </p>
          )}
          {pendingShifts.length === 0 ? (
            <div className="glass rounded-xl p-8 text-center">
              <div className="mb-2 text-4xl">✅</div>
              <p className="font-medium text-white">Nothing outstanding</p>
              <p className="mt-1 text-sm text-zinc-400">
                Every worked shift has a report in. Shifts appear here once a guard has
                started work.
              </p>
            </div>
          ) : (
            pendingShifts.map(shift => (
              <div
                key={shift.id}
                className="glass flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{shift.eventName}</p>
                  <p className="mt-0.5 text-sm text-zinc-400">
                    {shift.staffName}
                    {shift.date && ` • ${new Date(shift.date).toLocaleDateString("en-GB")}`}
                  </p>
                </div>
                {shift.requested ? (
                  <span className="shrink-0 rounded-lg bg-amber-500/15 px-3 py-2 text-sm font-medium text-amber-400">
                    ⏳ Awaiting report
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => requestReport(shift)}
                    disabled={requestingShiftId === shift.id}
                    className="shrink-0 rounded-lg bg-shield-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-shield-400 active:scale-[0.98] disabled:opacity-50"
                  >
                    {requestingShiftId === shift.id ? "Sending…" : "Request report"}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Shift Reports List */}
      {viewMode === "summaries" && (
        <div className="space-y-4">
          {summaries.length === 0 ? (
            <div className="glass rounded-xl p-8 text-center">
              <p className="text-zinc-400">No shift reports yet</p>
              <p className="text-sm text-zinc-500 mt-2">Reports will appear here when guards submit their post-shift summaries</p>
            </div>
          ) : (
            summaries.map(summary => (
              <div
                key={summary.id}
                className="glass rounded-xl p-4 cursor-pointer"
                onClick={() => setSelectedSummary(summary)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl ${
                      summary.total_incidents > 0 ? "bg-amber-500/20" : "bg-emerald-500/20"
                    }`}>
                      {summary.total_incidents > 0 ? "⚠️" : "✅"}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-white">{summary.event_name}</h3>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${
                          summary.total_incidents > 0 
                            ? "bg-amber-500/20 text-amber-400" 
                            : "bg-emerald-500/20 text-emerald-400"
                        }`}>
                          {summary.total_incidents > 0 
                            ? `${summary.total_incidents} incident${summary.total_incidents !== 1 ? "s" : ""}` 
                            : "No incidents"}
                        </span>
                      </div>
                      <p className="text-sm text-zinc-400 mt-1">
                        {new Date(summary.event_date).toLocaleDateString("en-GB")} • Reported by {summary.personnel_name}
                      </p>
                      {(summary.summary_text || summary.shift_notes) && (
                        <p className="text-sm text-zinc-300 mt-2 line-clamp-2">
                          {summary.summary_text || summary.shift_notes}
                        </p>
                      )}
                      {/* Show incident breakdown if there are incidents */}
                      {summary.total_incidents > 0 && (
                        <div className="flex gap-2 mt-2 flex-wrap">
                          {summary.ejections_count > 0 && (
                            <span className="text-xs bg-red-500/20 text-red-400 px-2 py-0.5 rounded-full">
                              🚪 {summary.ejections_count} ejection{summary.ejections_count !== 1 ? "s" : ""}
                            </span>
                          )}
                          {summary.medical_count > 0 && (
                            <span className="text-xs bg-blue-500/20 text-blue-400 px-2 py-0.5 rounded-full">
                              🏥 {summary.medical_count} medical
                            </span>
                          )}
                          {summary.disturbances_count > 0 && (
                            <span className="text-xs bg-orange-500/20 text-orange-400 px-2 py-0.5 rounded-full">
                              🔊 {summary.disturbances_count} disturbance{summary.disturbances_count !== 1 ? "s" : ""}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-500">
                      {new Date(summary.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <svg className="w-5 h-5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Shift Report Detail Modal */}
      {selectedSummary && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          onClick={() => setSelectedSummary(null)}
        >
          <div
            className="glass rounded-2xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">{selectedSummary.total_incidents > 0 ? "📋" : "✅"}</span>
                  <h2 className="text-xl font-bold text-white">
                    {selectedSummary.event_name}
                  </h2>
                </div>
                <p className="text-sm text-zinc-400">
                  {new Date(selectedSummary.event_date).toLocaleDateString("en-GB")} • Reported by {selectedSummary.personnel_name}
                </p>
              </div>
              <button
                onClick={() => setSelectedSummary(null)}
                className="text-zinc-400 hover:text-white transition"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Status Badge */}
            <div className="flex flex-wrap gap-2 mb-6">
              <span className={`text-sm px-3 py-1 rounded-full ${
                selectedSummary.total_incidents > 0 
                  ? "bg-amber-500/20 text-amber-400" 
                  : "bg-emerald-500/20 text-emerald-400"
              }`}>
                {selectedSummary.total_incidents > 0 
                  ? `${selectedSummary.total_incidents} incident${selectedSummary.total_incidents !== 1 ? "s" : ""} reported` 
                  : "✓ No incidents"}
              </span>
              <span className="text-sm bg-white/10 text-zinc-300 px-3 py-1 rounded-full">
                Submitted {new Date(selectedSummary.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>

            {/* Incident Breakdown */}
            {selectedSummary.total_incidents > 0 && (
              <div className="bg-white/5 rounded-lg p-4 mb-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-3">Incident Breakdown</h3>
                <div className="grid grid-cols-3 gap-4">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-red-400">{selectedSummary.ejections_count}</p>
                    <p className="text-xs text-zinc-400">🚪 Ejections</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-blue-400">{selectedSummary.medical_count}</p>
                    <p className="text-xs text-zinc-400">🏥 Medical</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-orange-400">{selectedSummary.disturbances_count}</p>
                    <p className="text-xs text-zinc-400">🔊 Disturbances</p>
                  </div>
                </div>
              </div>
            )}

            {/* Notable Events */}
            {selectedSummary.notable_events && selectedSummary.notable_events.length > 0 && (
              <div className="bg-white/5 rounded-lg p-4 mb-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-2">Notable Events</h3>
                <ul className="space-y-2">
                  {selectedSummary.notable_events.map((event, idx) => (
                    <li key={idx} className="text-white text-sm flex items-start gap-2">
                      <span className="text-amber-400">•</span>
                      {event}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Voice Transcript */}
            {selectedSummary.voice_transcript && (
              <div className="bg-white/5 rounded-lg p-4 mb-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-2">🎤 Voice Report</h3>
                <p className="text-white italic">&quot;{selectedSummary.voice_transcript}&quot;</p>
              </div>
            )}

            {/* Shift Notes */}
            {selectedSummary.shift_notes && (
              <div className="bg-white/5 rounded-lg p-4 mb-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-2">📝 Additional Notes</h3>
                <p className="text-white">{selectedSummary.shift_notes}</p>
              </div>
            )}

            {/* Summary Text */}
            {selectedSummary.summary_text && selectedSummary.summary_text !== selectedSummary.shift_notes && (
              <div className="bg-white/5 rounded-lg p-4 mb-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-2">Summary</h3>
                <p className="text-white">{selectedSummary.summary_text}</p>
              </div>
            )}

            {/* No additional details message */}
            {!selectedSummary.notable_events?.length && 
             !selectedSummary.voice_transcript && 
             !selectedSummary.shift_notes && 
             !selectedSummary.summary_text && 
             selectedSummary.total_incidents === 0 && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-4 text-center">
                <p className="text-emerald-400">✓ Clean shift - no incidents or issues reported</p>
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3 mt-6 pt-6 border-t border-white/10">
              <button
                type="button"
                onClick={() => generatePostShiftSummaryPDF({
                  event_name: selectedSummary.event_name,
                  event_date: selectedSummary.event_date,
                  personnel_name: selectedSummary.personnel_name,
                  created_at: selectedSummary.created_at,
                  total_incidents: selectedSummary.total_incidents,
                  ejections_count: selectedSummary.ejections_count,
                  medical_count: selectedSummary.medical_count,
                  disturbances_count: selectedSummary.disturbances_count,
                  notable_events: selectedSummary.notable_events,
                  voice_transcript: selectedSummary.voice_transcript,
                  summary_text: selectedSummary.summary_text,
                  shift_notes: selectedSummary.shift_notes,
                })}
                className="flex-1 glass rounded-lg px-4 py-2 text-sm text-white hover:bg-white/10 transition active:scale-[0.98]"
              >
                📄 Download PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined") window.alert("Email report will be available soon. Use Download PDF for now.");
                }}
                className="flex-1 glass rounded-lg px-4 py-2 text-sm text-white hover:bg-white/10 transition active:scale-[0.98]"
              >
                📧 Email Report
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Incidents View */}
      {viewMode === "incidents" && (
        <>
          {/* Type Breakdown */}
          <div className="glass rounded-xl p-4">
            <h3 className="font-semibold text-white mb-3">Incident Breakdown</h3>
            <div className="flex flex-wrap gap-2">
              {incidentsByType.map(({ type, count }) => (
                <button
                  key={type}
                  onClick={() => setFilter(filter === type ? "all" : type)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition ${
                    filter === type
                      ? "bg-shield-500 text-white"
                      : "bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  {incidentTypeLabels[type]} ({count})
                </button>
          ))}
        </div>
      </div>

          {/* Filters */}
          <div className="flex gap-4 flex-wrap">
            <div className="flex gap-2">
              <span className="text-sm text-zinc-400 py-2">Severity:</span>
              {(["all", "low", "medium", "high", "critical"] as const).map(sev => (
                <button
                  key={sev}
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition ${
                    severityFilter === sev
                      ? "bg-shield-500 text-white"
                      : "bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  {sev === "all" ? "All" : sev.charAt(0).toUpperCase() + sev.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Incident List */}
          <div className="space-y-4">
        {filteredIncidents.map(incident => (
          <div
            key={incident.id}
            className={`glass rounded-xl p-4 cursor-pointer transition ${
              !incident.acknowledged ? "border border-amber-500/30" : ""
            }`}
            onClick={() => setSelectedIncident(incident)}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl ${
                  incident.severity === "critical" || incident.severity === "high"
                    ? "bg-red-500/20"
                    : incident.severity === "medium"
                    ? "bg-amber-500/20"
                    : "bg-blue-500/20"
                }`}>
                  {incidentTypeLabels[incident.type].split(" ")[0]}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-white">{incidentTypeLabels[incident.type].split(" ")[1]}</h3>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${severityColors[incident.severity]}`}>
                      {incident.severity}
                    </span>
                    {!incident.acknowledged && (
                      <span className="text-xs bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">
                        Awaiting review
                      </span>
                    )}
                    {incident.policeInvolved && (
                      <span className="text-xs bg-blue-500/20 text-blue-400 px-2 py-0.5 rounded-full">
                        🚔 Police
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-zinc-400 mt-1">
                    {incident.eventName} • {new Date(incident.eventDate).toLocaleDateString("en-GB")} • {incident.reportedAt}
                  </p>
                  <p className="text-sm text-zinc-400">
                    📍 {incident.location} • Reported by {incident.reportedBy}
                  </p>
                </div>
              </div>
              <svg className="w-5 h-5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </div>
            <p className="mt-3 text-sm text-zinc-300 line-clamp-2">{incident.description}</p>
          </div>
          ))}
          </div>

          {/* Incident Detail Modal */}
          {selectedIncident && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          onClick={() => setSelectedIncident(null)}
        >
          <div
            className="glass rounded-2xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">{incidentTypeLabels[selectedIncident.type].split(" ")[0]}</span>
                  <h2 className="text-xl font-bold text-white">
                    {incidentTypeLabels[selectedIncident.type].split(" ")[1]} Incident
                  </h2>
                </div>
                <p className="text-sm text-zinc-400">
                  {selectedIncident.eventName} • {new Date(selectedIncident.eventDate).toLocaleDateString("en-GB")}
                </p>
              </div>
              <button
                onClick={() => setSelectedIncident(null)}
                className="text-zinc-400 hover:text-white transition"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Badges */}
            <div className="flex flex-wrap gap-2 mb-6">
              <span className={`text-sm px-3 py-1 rounded-full ${severityColors[selectedIncident.severity]}`}>
                Severity: {selectedIncident.severity}
              </span>
              <span className={`text-sm px-3 py-1 rounded-full ${
                selectedIncident.acknowledged ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"
              }`}>
                {selectedIncident.acknowledged ? "✓ Reviewed" : "⏳ Awaiting review"}
              </span>
              <span className="text-sm bg-white/10 text-zinc-300 px-3 py-1 rounded-full font-mono">
                Ref {selectedIncident.reference}
              </span>
              {selectedIncident.policeInvolved && (
                <span className="text-sm bg-blue-500/20 text-blue-400 px-3 py-1 rounded-full">
                  🚔 Police Involved
                </span>
              )}
            </div>

            {/* Details */}
            <div className="space-y-4">
              <div className="bg-white/5 rounded-lg p-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-2">Description</h3>
                <p className="text-white">{selectedIncident.description}</p>
              </div>

              <div className="bg-white/5 rounded-lg p-4">
                <h3 className="text-sm font-medium text-zinc-400 mb-2">Actions Taken</h3>
                <p className="text-white">{selectedIncident.actionsTaken}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white/5 rounded-lg p-4">
                  <h3 className="text-sm font-medium text-zinc-400 mb-1">Location</h3>
                  <p className="text-white">{selectedIncident.location}</p>
                </div>
                <div className="bg-white/5 rounded-lg p-4">
                  <h3 className="text-sm font-medium text-zinc-400 mb-1">Time Reported</h3>
                  <p className="text-white">{selectedIncident.reportedAt}</p>
                </div>
                <div className="bg-white/5 rounded-lg p-4">
                  <h3 className="text-sm font-medium text-zinc-400 mb-1">Reported By</h3>
                  <p className="text-white">{selectedIncident.reportedBy}</p>
                </div>
                <div className="bg-white/5 rounded-lg p-4">
                  <h3 className="text-sm font-medium text-zinc-400 mb-1">Witnesses</h3>
                  <p className="text-white">{selectedIncident.witnessCount || "Not recorded"}</p>
                </div>
              </div>

              {selectedIncident.policeReference && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                  <h3 className="text-sm font-medium text-blue-400 mb-1">Police Reference</h3>
                  <p className="text-white font-mono">{selectedIncident.policeReference}</p>
                </div>
              )}
            </div>

            {/* Actions */}
            {actionError && (
              <p className="mt-4 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {actionError}
              </p>
            )}
            <div className="flex gap-3 mt-6 pt-6 border-t border-white/10">
              <button
                type="button"
                onClick={() => generateIncidentReportPDF(selectedIncident)}
                className="flex-1 glass rounded-lg px-4 py-2 text-sm text-white hover:bg-white/10 transition active:scale-[0.98]"
              >
                📄 Download PDF
              </button>
              {!selectedIncident.acknowledged && (
                <button
                  type="button"
                  onClick={() => acknowledgeIncident(selectedIncident)}
                  disabled={acknowledging}
                  className="flex-1 rounded-lg bg-shield-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-shield-400 active:scale-[0.98] disabled:opacity-50"
                >
                  {acknowledging ? "Saving…" : "✓ Mark reviewed"}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}

          {filteredIncidents.length === 0 && (
            <div className="glass rounded-xl p-8 text-center">
              <p className="text-zinc-400">No incidents match your filters</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
