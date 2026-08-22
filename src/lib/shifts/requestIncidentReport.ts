import type { SupabaseClient } from "@supabase/supabase-js";
import { sendGroupMessage } from "@/lib/db/mission-control";

export type IncidentReportRequest = {
  shiftId: string;
  /** Used to find the Mission Control chat; without it the guard is never told. */
  bookingId: string | null;
  venueId?: string | null;
};

const REQUEST_MESSAGE =
  "📋 **Incident Report Requested**\n\nPlease submit a post-shift incident report for this shift. Tap here to fill out the report.";

/**
 * Flags a shift as needing a post-shift report and posts the request into
 * Mission Control, which is where the guard actually sees it.
 *
 * The message carries a singular `shift_id`. The guard's app matches a
 * submission back to its request on that key, so an array of ids would leave
 * the request showing as outstanding forever.
 */
export async function requestIncidentReport(
  supabase: SupabaseClient<any>,
  { shiftId, bookingId, venueId }: IncidentReportRequest,
): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id ?? null;

  const { error } = await supabase
    .from("shifts")
    .update({
      incident_report_requested: true,
      incident_report_requested_at: new Date().toISOString(),
      incident_report_requested_by: userId,
    })
    .eq("id", shiftId);

  if (error) throw error;

  if (!bookingId) return;

  const { data: chat } = await supabase
    .from("group_chats")
    .select("id")
    .eq("booking_id", bookingId)
    .eq("chat_type", "mission_control")
    .maybeSingle();

  if (!chat) return;

  await sendGroupMessage(supabase, chat.id, REQUEST_MESSAGE, "system", {
    type: "incident_report_request",
    shift_id: shiftId,
    venue_id: venueId ?? null,
    action: "request_incident_report",
  });
}
