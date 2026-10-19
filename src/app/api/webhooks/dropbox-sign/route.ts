/**
 * Dropbox Sign (HelloSign) webhook.
 * Configure callback URL: https://YOUR-APP/api/webhooks/dropbox-sign
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

/**
 * Documented Dropbox Sign verification: every callback carries
 * event.event_hash = hex HMAC-SHA256(api_key, `${event_time}${event_type}`).
 * Fail-closed — this route writes signature status via the service role.
 */
function verifyDropboxSignEvent(event: {
  event_time?: string;
  event_type?: string;
  event_hash?: string;
}): boolean {
  const key = process.env.DROPBOX_SIGN_API_KEY?.trim();
  if (!key || !event.event_time || !event.event_type || !event.event_hash) {
    return false;
  }
  const expected = createHmac("sha256", key)
    .update(`${event.event_time}${event.event_type}`)
    .digest("hex");
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(event.event_hash));
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  let payload: {
    event?: { event_type?: string; event_time?: string; event_hash?: string };
    signature_request?: {
      signature_request_id?: string;
      metadata?: { shield_request_id?: string };
      is_complete?: boolean;
      files_url?: string;
    };
  };

  try {
    // Dropbox Sign often posts as multipart with json field — try JSON first.
    payload = JSON.parse(rawBody);
  } catch {
    // multipart: json=<urlencoded>
    const params = new URLSearchParams(rawBody);
    const json = params.get("json");
    if (!json) {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }
    payload = JSON.parse(json);
  }

  const eventType = payload.event?.event_type;
  const requestId = payload.signature_request?.signature_request_id;
  const shieldId = payload.signature_request?.metadata?.shield_request_id;

  if (!process.env.DROPBOX_SIGN_API_KEY?.trim()) {
    console.error("[dropbox-sign webhook] DROPBOX_SIGN_API_KEY not set — rejecting event");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }
  if (!verifyDropboxSignEvent(payload.event ?? {})) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  // Acknowledge callback test events (post-verification).
  if (eventType === "callback_test") {
    return new NextResponse("Hello API Event Received", { status: 200 });
  }

  if (!requestId && !shieldId) {
    return new NextResponse("Hello API Event Received", { status: 200 });
  }

  let query = supabaseAdmin.from("booking_signature_requests").select("id, status");
  if (shieldId) query = query.eq("id", shieldId);
  else query = query.eq("provider", "dropbox_sign").eq("provider_request_id", requestId!);

  const { data: row } = await query.maybeSingle();
  if (!row) {
    return new NextResponse("Hello API Event Received", { status: 200 });
  }

  let status = row.status as string;
  if (
    eventType === "signature_request_all_signed" ||
    eventType === "signature_request_signed" ||
    payload.signature_request?.is_complete
  ) {
    status = "signed";
  } else if (eventType === "signature_request_declined") {
    status = "declined";
  } else if (eventType === "signature_request_canceled") {
    status = "voided";
  } else if (eventType === "signature_request_viewed") {
    status = "viewed";
  } else if (eventType === "signature_request_sent") {
    status = "sent";
  }

  await supabaseAdmin
    .from("booking_signature_requests")
    .update({
      status,
      provider_request_id: requestId ?? undefined,
      signed_file_url:
        status === "signed"
          ? payload.signature_request?.files_url ?? null
          : undefined,
      completed_at:
        status === "signed" || status === "declined"
          ? new Date().toISOString()
          : undefined,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);

  // Dropbox Sign expects this exact response string.
  return new NextResponse("Hello API Event Received", { status: 200 });
}
