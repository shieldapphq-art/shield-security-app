/**
 * Notify agencies when a venue posts a staffing opportunity (RFP).
 * Matches on city / service_areas (no lat/lng on agencies yet).
 */

import { createClient } from "@supabase/supabase-js";
import { sendPushNotification } from "@/lib/notifications/push-service";

const MAX_AGENCIES = 40;

export type NotifyAgenciesResult = {
  agencies_notified: number;
  request_id: string;
};

function norm(s: string | null | undefined): string {
  return (s || "").trim().toLowerCase();
}

export async function notifyAgenciesForRequest(
  requestId: string,
): Promise<NotifyAgenciesResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const supabase = createClient(url, key);

  const { data: request, error } = await supabase
    .from("security_requests")
    .select(
      "id, title, event_date, partners_only, venue_id, venues(id, name, city, user_id)",
    )
    .eq("id", requestId)
    .maybeSingle();

  if (error || !request) {
    console.error("[notify-agencies] request lookup failed:", error?.message);
    return { agencies_notified: 0, request_id: requestId };
  }

  // PostgREST returns embedded relations as an object or an array depending on
  // the FK shape — tolerate both.
  const venueRaw = (request as { venues?: unknown }).venues;
  const venue = (Array.isArray(venueRaw) ? venueRaw[0] : venueRaw) as {
    id: string;
    name: string | null;
    city: string | null;
    user_id: string;
  } | null;
  const venueCity = norm(venue?.city);

  let agencyIds: string[] = [];

  if (request.partners_only) {
    const { data: partnerships } = await supabase
      .from("venue_agency_partnerships")
      .select("agency_id")
      .eq("venue_id", request.venue_id)
      .eq("status", "active");
    agencyIds = (partnerships ?? []).map((p) => p.agency_id).filter(Boolean);
  } else {
    const { data: agencies } = await supabase
      .from("agencies")
      .select("id, city, service_areas, user_id, name")
      .eq("is_active", true)
      .limit(200);

    const matched = (agencies ?? []).filter((a) => {
      if (!venueCity) return true; // broad fan-out if venue city unknown
      const cityMatch = norm(a.city) === venueCity;
      const areas = Array.isArray(a.service_areas) ? a.service_areas : [];
      const areaMatch = areas.some((t: string) => norm(t) === venueCity);
      return cityMatch || areaMatch;
    });
    agencyIds = matched.map((a) => a.id);
  }

  agencyIds = [...new Set(agencyIds)].slice(0, MAX_AGENCIES);
  if (agencyIds.length === 0) {
    return { agencies_notified: 0, request_id: requestId };
  }

  const { data: agencyRows } = await supabase
    .from("agencies")
    .select("id, user_id, name")
    .in("id", agencyIds);

  let sent = 0;
  const title = "New staffing opportunity";
  const body = `${venue?.name ?? "A venue"} needs cover: ${request.title} (${request.event_date})`;

  for (const agency of agencyRows ?? []) {
    if (!agency.user_id) continue;
    try {
      await sendPushNotification({
        userId: agency.user_id,
        type: "agency_opportunity",
        title,
        body,
        data: {
          type: "agency_opportunity",
          request_id: requestId,
          path: "/d/agency/requests",
        },
      });
      sent += 1;
    } catch (e) {
      console.warn("[notify-agencies] push failed:", agency.id, e);
    }
  }

  return { agencies_notified: sent, request_id: requestId };
}
