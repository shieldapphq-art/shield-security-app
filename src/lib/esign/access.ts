/**
 * Auth helpers for booking paperwork APIs.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type PaperworkBookingAccess = {
  bookingId: string;
  agencyId: string | null;
  venueId: string | null;
};

export async function resolvePaperworkBookingAccess(
  admin: SupabaseClient,
  userId: string,
  bookingId: string,
): Promise<PaperworkBookingAccess | null> {
  const { data: booking } = await admin
    .from("bookings")
    .select("id, agency_id, venue_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (!booking) return null;

  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .or(`user_id.eq.${userId},id.eq.${userId}`)
    .maybeSingle();
  const ownerIds = [...new Set([userId, profile?.id].filter(Boolean))] as string[];

  if (booking.agency_id) {
    const { data: agency } = await admin
      .from("agencies")
      .select("id")
      .eq("id", booking.agency_id)
      .in("user_id", ownerIds)
      .maybeSingle();
    if (agency) {
      return {
        bookingId: booking.id,
        agencyId: booking.agency_id,
        venueId: booking.venue_id,
      };
    }
  }

  if (booking.venue_id) {
    const { data: venue } = await admin
      .from("venues")
      .select("id")
      .eq("id", booking.venue_id)
      .in("user_id", ownerIds)
      .maybeSingle();
    if (venue) {
      return {
        bookingId: booking.id,
        agencyId: booking.agency_id,
        venueId: booking.venue_id,
      };
    }
  }

  return null;
}
