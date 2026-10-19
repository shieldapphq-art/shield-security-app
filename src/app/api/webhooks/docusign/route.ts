/**
 * DocuSign Connect webhook.
 * Configure Connect to POST JSON to https://YOUR-APP/api/webhooks/docusign
 * with HMAC enabled; put the Connect HMAC key in DOCUSIGN_CONNECT_HMAC_KEY.
 *
 * Fail-closed: without a configured key or a valid X-DocuSign-Signature-N
 * header the event is rejected — this route writes signature status via the
 * service role, so unsigned payloads must never be trusted.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

/** DocuSign sends Base64(HMAC-SHA256(key, rawBody)) in X-DocuSign-Signature-N. */
function verifyDocusignHmac(request: NextRequest, rawBody: string): boolean {
  const key = process.env.DOCUSIGN_CONNECT_HMAC_KEY?.trim();
  if (!key) return false;

  const expected = createHmac("sha256", key).update(rawBody).digest("base64");
  // DocuSign can be configured with multiple keys — check every signature header.
  for (let i = 1; i <= 3; i++) {
    const header = request.headers.get(`x-docusign-signature-${i}`);
    if (!header) continue;
    try {
      if (timingSafeEqual(Buffer.from(expected), Buffer.from(header.trim()))) {
        return true;
      }
    } catch {
      // length mismatch — keep checking other headers
    }
  }
  return false;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  if (!process.env.DOCUSIGN_CONNECT_HMAC_KEY?.trim()) {
    console.error("[docusign webhook] DOCUSIGN_CONNECT_HMAC_KEY not set — rejecting event");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }
  if (!verifyDocusignHmac(request, rawBody)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    parsed = null;
  }
  const payload = parsed as {
    event?: string;
    apiVersion?: string;
    data?: {
      envelopeId?: string;
      envelopeSummary?: {
        status?: string;
        envelopeId?: string;
        customFields?: {
          textCustomFields?: { name?: string; value?: string }[];
        };
      };
    };
    // Legacy XML-ish JSON shapes
    EnvelopeStatus?: {
      EnvelopeID?: string;
      Status?: string;
      CustomFields?: { Name?: string; Value?: string }[];
    };
  } | null;

  if (!payload) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const envelopeId =
    payload.data?.envelopeId ||
    payload.data?.envelopeSummary?.envelopeId ||
    payload.EnvelopeStatus?.EnvelopeID;

  const statusRaw = (
    payload.data?.envelopeSummary?.status ||
    payload.EnvelopeStatus?.Status ||
    ""
  ).toLowerCase();

  const customFields =
    payload.data?.envelopeSummary?.customFields?.textCustomFields ||
    payload.EnvelopeStatus?.CustomFields ||
    [];

  let shieldId: string | undefined;
  for (const f of customFields) {
    const name = "name" in f ? f.name : (f as { Name?: string }).Name;
    const value = "value" in f ? f.value : (f as { Value?: string }).Value;
    if (name === "shield_request_id" && value) {
      shieldId = value;
      break;
    }
  }

  if (!envelopeId && !shieldId) {
    return NextResponse.json({ received: true });
  }

  let query = supabaseAdmin.from("booking_signature_requests").select("id");
  if (shieldId) query = query.eq("id", shieldId);
  else query = query.eq("provider", "docusign").eq("provider_request_id", envelopeId!);

  const { data: row } = await query.maybeSingle();
  if (!row) {
    return NextResponse.json({ received: true });
  }

  let status = "sent";
  if (statusRaw === "completed") status = "signed";
  else if (statusRaw === "declined") status = "declined";
  else if (statusRaw === "voided") status = "voided";
  else if (statusRaw === "delivered" || statusRaw === "sent") status = "sent";

  await supabaseAdmin
    .from("booking_signature_requests")
    .update({
      status,
      provider_request_id: envelopeId ?? undefined,
      completed_at:
        status === "signed" || status === "declined"
          ? new Date().toISOString()
          : undefined,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);

  return NextResponse.json({ received: true });
}
