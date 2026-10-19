import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Public endpoint (excluded from the site gate + auth middleware). Inserts run
// with the service role so the waitlist_leads table stays locked down under RLS.

const SEGMENTS = ["guard", "venue", "agency"] as const;
type Segment = (typeof SEGMENTS)[number];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizePhone(raw: string): string {
  // Keep a leading + then digits only; strip spaces, dashes, brackets.
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[^\d]/g, "");
  return hasPlus ? `+${digits}` : digits;
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ error: "Waitlist is not configured" }, { status: 503 });
  }

  let body: {
    full_name?: unknown;
    organization_name?: unknown;
    email?: unknown;
    phone?: unknown;
    segment?: unknown;
    source?: unknown;
    referrer?: unknown;
    utm?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const organizationName =
    typeof body.organization_name === "string" ? body.organization_name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const phoneRaw = typeof body.phone === "string" ? body.phone : "";
  const segment = typeof body.segment === "string" ? body.segment : "";
  const source =
    typeof body.source === "string" && body.source.trim() ? body.source.trim().slice(0, 60) : "web";
  const referrer =
    typeof body.referrer === "string" && body.referrer.trim()
      ? body.referrer.trim().slice(0, 500)
      : null;
  const utm =
    body.utm && typeof body.utm === "object" && !Array.isArray(body.utm) ? body.utm : null;

  if (!fullName || fullName.length > 120) {
    return NextResponse.json({ error: "Please enter your name" }, { status: 400 });
  }
  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Please enter a valid email" }, { status: 400 });
  }
  const phone = normalizePhone(phoneRaw);
  if (phone.replace(/\D/g, "").length < 7) {
    return NextResponse.json({ error: "Please enter a valid phone number" }, { status: 400 });
  }
  if (!SEGMENTS.includes(segment as Segment)) {
    return NextResponse.json({ error: "Invalid segment" }, { status: 400 });
  }
  if (segment === "venue" || segment === "agency") {
    if (!organizationName || organizationName.length > 160) {
      return NextResponse.json(
        {
          error:
            segment === "venue"
              ? "Please enter your venue name"
              : "Please enter your agency name",
        },
        { status: 400 },
      );
    }
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error } = await supabase.from("waitlist_leads").insert({
    segment,
    full_name: fullName,
    organization_name: organizationName || null,
    email,
    phone,
    source,
    referrer,
    utm,
  });

  if (error) {
    // Unique violation = already on this list. Treat as success so double-taps
    // and re-scans never surface an error to the person signing up.
    if (error.code === "23505") {
      return NextResponse.json({ ok: true, alreadyJoined: true });
    }
    console.error("[waitlist] insert failed", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
