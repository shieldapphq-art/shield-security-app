import { NextRequest, NextResponse } from "next/server";
import { sendPushNotification } from "@/lib/notifications/push-service";

// Internal-server-to-server token for trusted callers (cron, webhooks). NEVER
// expose this to the client. The previous implementation accepted the Supabase
// service role key in the `x-service-key` header, which leaked the key on every
// internal call — that's now removed.
const internalApiSecret = process.env.INTERNAL_API_SECRET;

async function authorize(request: NextRequest): Promise<NextResponse | null> {
  const authHeader = request.headers.get("authorization");

  // Server-to-server only: bearer the internal secret. There is deliberately
  // no user-authenticated path — this route can push to ANY userId, so letting
  // arbitrary logged-in users call it enabled phishing/spam pushes. All
  // in-app notification sends go through sendPushNotification() server-side.
  if (internalApiSecret && authHeader === `Bearer ${internalApiSecret}`) {
    return null;
  }
  if (!internalApiSecret) {
    console.error("[notifications/send] INTERNAL_API_SECRET not set — refusing all calls");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function POST(request: NextRequest) {
  try {
    const denied = await authorize(request);
    if (denied) return denied;

    const { userId, type, title, body, data } = await request.json();

    if (!userId || !type) {
      return NextResponse.json(
        { error: "userId and type required" },
        { status: 400 },
      );
    }

    const success = await sendPushNotification({
      userId,
      type,
      title: title || "Shield Notification",
      body: body || "",
      data,
    });

    return NextResponse.json({ success });
  } catch (error) {
    console.error("Send notification error:", error);
    return NextResponse.json(
      { error: "Failed to send notification" },
      { status: 500 },
    );
  }
}
