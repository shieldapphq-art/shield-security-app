import { NextRequest, NextResponse } from "next/server";
import { getServiceSupabase, requireAdminUser } from "@/lib/auth/requireAdmin";

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const admin = getServiceSupabase();
  const { data, error } = await admin
    .from("personnel")
    .select("id, display_name, intro_video_playback_id, intro_video_uploaded_at, intro_video_status")
    .eq("intro_video_status", "pending")
    .order("intro_video_uploaded_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { personnelId, action } = (await request.json()) as {
    personnelId?: string;
    action?: "approve" | "reject";
  };
  if (!personnelId || (action !== "approve" && action !== "reject")) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const admin = getServiceSupabase();
  const { error } = await admin
    .from("personnel")
    .update({
      intro_video_status: action === "approve" ? "approved" : "rejected",
      intro_video_reviewed_at: new Date().toISOString(),
    })
    .eq("id", personnelId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
