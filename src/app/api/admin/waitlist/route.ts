import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase, requireAdminUser } from "@/lib/auth/requireAdmin";

const STATUSES = ["new", "contacted", "converted", "dismissed"] as const;
type WaitlistStatus = (typeof STATUSES)[number];

function isStatus(v: unknown): v is WaitlistStatus {
  return typeof v === "string" && (STATUSES as readonly string[]).includes(v);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const segment = request.nextUrl.searchParams.get("segment");
  const status = request.nextUrl.searchParams.get("status");

  const admin = getServiceSupabase();
  let q = admin
    .from("waitlist_leads")
    .select(
      "id, segment, full_name, email, phone, organization_name, source, utm, referrer, status, admin_notes, reviewed_at, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (segment && ["guard", "venue", "agency"].includes(segment)) {
    q = q.eq("segment", segment);
  }
  if (status && status !== "all" && isStatus(status)) {
    q = q.eq("status", status);
  }

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error || !auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json()) as {
    id?: string;
    status?: string;
    admin_notes?: string;
  };

  if (!body.id || typeof body.id !== "string") {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    reviewed_at: new Date().toISOString(),
    reviewed_by: auth.user.id,
  };

  if (body.status !== undefined) {
    if (!isStatus(body.status)) {
      return NextResponse.json({ error: "invalid status" }, { status: 400 });
    }
    patch.status = body.status;
  }
  if (typeof body.admin_notes === "string") {
    patch.admin_notes = body.admin_notes.trim() || null;
  }

  const admin = getServiceSupabase();
  const { error } = await admin.from("waitlist_leads").update(patch).eq("id", body.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
