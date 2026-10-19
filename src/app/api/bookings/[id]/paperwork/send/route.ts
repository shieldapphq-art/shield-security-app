/**
 * POST /api/bookings/[id]/paperwork/send
 * Body: { documentId, personnelId, provider: 'dropbox_sign' | 'docusign' }
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolvePaperworkBookingAccess } from "@/lib/esign/access";
import { providerReady, sendEsign, type EsignProvider } from "@/lib/esign/providers";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const PROVIDERS: EsignProvider[] = ["dropbox_sign", "docusign"];

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey);
  const {
    data: { user },
  } = await authClient.auth.getUser(token);
  if (!user) {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }

  const { id: bookingId } = await params;
  const admin = createClient(supabaseUrl, supabaseServiceKey);
  const access = await resolvePaperworkBookingAccess(admin, user.id, bookingId);
  if (!access) {
    return NextResponse.json({ error: "Booking not found or access denied" }, { status: 403 });
  }

  const body = (await request.json()) as {
    documentId?: string;
    personnelId?: string;
    provider?: string;
    signerEmail?: string;
    signerName?: string;
  };

  if (!body.documentId || !body.personnelId || !body.provider) {
    return NextResponse.json(
      { error: "documentId, personnelId, and provider are required" },
      { status: 400 },
    );
  }
  if (!PROVIDERS.includes(body.provider as EsignProvider)) {
    return NextResponse.json(
      { error: "provider must be dropbox_sign or docusign" },
      { status: 400 },
    );
  }
  const provider = body.provider as EsignProvider;
  if (!providerReady(provider)) {
    return NextResponse.json(
      {
        error:
          provider === "dropbox_sign"
            ? "Dropbox Sign is not configured on the server (DROPBOX_SIGN_API_KEY)."
            : "DocuSign is not configured on the server (DOCUSIGN_* env vars).",
      },
      { status: 503 },
    );
  }

  const { data: doc } = await admin
    .from("booking_documents")
    .select("*")
    .eq("id", body.documentId)
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (!doc) {
    return NextResponse.json({ error: "Document not found on this booking" }, { status: 404 });
  }

  // Confirm guard is on a shift for this booking.
  const { data: shift } = await admin
    .from("shifts")
    .select("id, personnel_id")
    .eq("booking_id", bookingId)
    .eq("personnel_id", body.personnelId)
    .limit(1)
    .maybeSingle();
  if (!shift) {
    return NextResponse.json(
      { error: "That guard is not assigned to a shift on this booking." },
      { status: 400 },
    );
  }

  const { data: personnel } = await admin
    .from("personnel")
    .select("id, display_name, user_id")
    .eq("id", body.personnelId)
    .maybeSingle();
  if (!personnel) {
    return NextResponse.json({ error: "Guard not found" }, { status: 404 });
  }

  let signerEmail = body.signerEmail?.trim() || "";
  let signerName =
    body.signerName?.trim() || personnel.display_name || "Security staff";

  if (!signerEmail && personnel.user_id) {
    const { data: profile } = await admin
      .from("profiles")
      .select("email, display_name")
      .or(`id.eq.${personnel.user_id},user_id.eq.${personnel.user_id}`)
      .maybeSingle();
    signerEmail = profile?.email?.trim() || "";
    if (profile?.display_name) signerName = profile.display_name;
  }

  if (!signerEmail || !signerEmail.includes("@")) {
    return NextResponse.json(
      {
        error:
          "Guard has no email on file. Add an email on their profile or pass signerEmail.",
      },
      { status: 400 },
    );
  }

  // Signed URL for private bucket (provider must fetch the file).
  const { data: signed, error: signErr } = await admin.storage
    .from("booking-paperwork")
    .createSignedUrl(doc.file_path, 60 * 60);
  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message || "Could not create file URL for e-sign provider" },
      { status: 500 },
    );
  }

  const { data: draft, error: insertErr } = await admin
    .from("booking_signature_requests")
    .insert({
      booking_id: bookingId,
      booking_document_id: doc.id,
      personnel_id: body.personnelId,
      provider,
      status: "draft",
      signer_email: signerEmail,
      signer_name: signerName,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (insertErr || !draft) {
    return NextResponse.json(
      { error: insertErr?.message || "Failed to create signature request" },
      { status: 500 },
    );
  }

  try {
    const result = await sendEsign(provider, {
      fileUrl: signed.signedUrl,
      fileName: doc.file_name,
      title: doc.title,
      signerEmail,
      signerName,
      clientRequestId: draft.id,
      message: `Please sign this document for your Shield HQ booking.`,
    });

    const { data: updated, error: updErr } = await admin
      .from("booking_signature_requests")
      .update({
        provider_request_id: result.providerRequestId,
        status: "sent",
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error: null,
      })
      .eq("id", draft.id)
      .select("*")
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }
    return NextResponse.json(updated);
  } catch (e) {
    const message = e instanceof Error ? e.message : "E-sign send failed";
    await admin
      .from("booking_signature_requests")
      .update({
        status: "error",
        last_error: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", draft.id);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
