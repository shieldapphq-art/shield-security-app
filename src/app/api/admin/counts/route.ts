import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase, requireAdminUser } from "@/lib/auth/requireAdmin";

/** Hub badge counts for the founder admin portal. */
export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const admin = getServiceSupabase();
  const [agencies, venues, personnel, waitlist] = await Promise.all([
    admin
      .from("agencies")
      .select("id", { count: "exact", head: true })
      .eq("review_status", "pending"),
    admin
      .from("venues")
      .select("id", { count: "exact", head: true })
      .eq("review_status", "pending"),
    admin
      .from("personnel")
      .select("id", { count: "exact", head: true })
      .eq("review_status", "pending"),
    admin
      .from("waitlist_leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),
  ]);

  return NextResponse.json({
    agencies_pending: agencies.count ?? 0,
    venues_pending: venues.count ?? 0,
    guards_pending: personnel.count ?? 0,
    waitlist_new: waitlist.count ?? 0,
  });
}
