/**
 * GET  /api/bookings/[id]/paperwork — list docs + signature requests
 * POST /api/bookings/[id]/paperwork — register an uploaded document
 * Body: { title, fileName, filePath, mimeType?, fileSize? }
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolvePaperworkBookingAccess } from "@/lib/esign/access";
import {
  docusignConfigured,
  dropboxSignConfigured,
} from "@/lib/esign/providers";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

async function authUser(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return null;
  const authClient = createClient(supabaseUrl, supabaseAnonKey);
  const {
    data: { user },
  } = await authClient.auth.getUser(token);
  return user;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await authUser(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { id: bookingId } = await params;
  const admin = createClient(supabaseUrl, supabaseServiceKey);
  const access = await resolvePaperworkBookingAccess(admin, user.id, bookingId);
  if (!access) {
    return NextResponse.json({ error: "Booking not found or access denied" }, { status: 403 });
  }

  const [{ data: documents }, { data: requests }, { data: shifts }] =
    await Promise.all([
      admin
        .from("booking_documents")
        .select("*")
        .eq("booking_id", bookingId)
        .order("created_at", { ascending: false }),
      admin
        .from("booking_signature_requests")
        .select("*")
        .eq("booking_id", bookingId)
        .order("created_at", { ascending: false }),
      admin
        .from("shifts")
        .select(
          "id, personnel_id, role, status, personnel:personnel_id(id, display_name, user_id)",
        )
        .eq("booking_id", bookingId)
        .not("personnel_id", "is", null),
    ]);

  // Resolve emails for placed guards from profiles.
  const personnelUserIds = (shifts ?? [])
    .map((s) => {
      const p = s.personnel as { user_id?: string } | null;
      return p?.user_id;
    })
    .filter(Boolean) as string[];

  let emailByUserId = new Map<string, string | null>();
  if (personnelUserIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, user_id, email")
      .or(
        [
          ...personnelUserIds.map((id) => `id.eq.${id}`),
          ...personnelUserIds.map((id) => `user_id.eq.${id}`),
        ].join(","),
      );
    for (const p of profiles ?? []) {
      if (p.id) emailByUserId.set(p.id, p.email);
      if (p.user_id) emailByUserId.set(p.user_id, p.email);
    }
  }

  const placedGuards = (shifts ?? []).map((s) => {
    const p = s.personnel as {
      id?: string;
      display_name?: string;
      user_id?: string;
    } | null;
    const uid = p?.user_id ?? null;
    return {
      shiftId: s.id,
      personnelId: s.personnel_id,
      role: s.role,
      status: s.status,
      displayName: p?.display_name ?? "Guard",
      email: uid ? emailByUserId.get(uid) ?? null : null,
    };
  });

  return NextResponse.json({
    documents: documents ?? [],
    signatureRequests: requests ?? [],
    placedGuards,
    providers: {
      dropbox_sign: dropboxSignConfigured(),
      docusign: docusignConfigured(),
    },
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await authUser(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { id: bookingId } = await params;
  const admin = createClient(supabaseUrl, supabaseServiceKey);
  const access = await resolvePaperworkBookingAccess(admin, user.id, bookingId);
  if (!access) {
    return NextResponse.json({ error: "Booking not found or access denied" }, { status: 403 });
  }

  const body = (await request.json()) as {
    title?: string;
    fileName?: string;
    filePath?: string;
    mimeType?: string;
    fileSize?: number;
  };

  if (!body.title?.trim() || !body.fileName?.trim() || !body.filePath?.trim()) {
    return NextResponse.json(
      { error: "title, fileName, and filePath are required" },
      { status: 400 },
    );
  }

  const { data, error } = await admin
    .from("booking_documents")
    .insert({
      booking_id: bookingId,
      uploaded_by: user.id,
      agency_id: access.agencyId,
      venue_id: access.venueId,
      title: body.title.trim(),
      file_name: body.fileName.trim(),
      file_path: body.filePath.trim(),
      mime_type: body.mimeType || "application/pdf",
      file_size: body.fileSize ?? null,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}
