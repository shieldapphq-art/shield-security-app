/**
 * Voice-room push notifications.
 *
 * POST /api/mission-control/voice-notify
 * Body:
 *   { chatId, kind: "room_started" }              → notify every other member
 *   { chatId, kind: "promoted", targetUserId }    → notify the promoted member
 *
 * Only the chat owner (host) may trigger these. Auth is via the same
 * Bearer/cookie pattern as the Agora token route.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  sendPushNotification,
  sendBulkPushNotifications,
  NotificationTemplates,
} from "@/lib/notifications/push-service";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

async function getAuthUserId(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const admin = createClient(supabaseUrl, supabaseServiceKey);
    const { data } = await admin.auth.getUser(token);
    return data.user?.id ?? null;
  }
  try {
    const { createClient: createServerClient } = await import("@/lib/supabase/server");
    const sb = await createServerClient();
    const {
      data: { session },
    } = await sb.auth.getSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { chatId, kind, targetUserId } = await request.json();
    if (!chatId || !kind) {
      return NextResponse.json({ error: "chatId and kind are required" }, { status: 400 });
    }

    const admin = createClient(supabaseUrl, supabaseServiceKey);

    // Only the chat owner may fan out room notifications.
    const { data: ownerRow } = await admin
      .from("group_chat_members")
      .select("user_id, display_name")
      .eq("group_chat_id", chatId)
      .eq("user_id", userId)
      .eq("role", "owner")
      .maybeSingle();

    if (!ownerRow) {
      return NextResponse.json({ error: "Only the host can notify the room" }, { status: 403 });
    }

    const { data: chat } = await admin
      .from("group_chats")
      .select("name")
      .eq("id", chatId)
      .maybeSingle();
    const chatName = chat?.name || "Mission Control";

    if (kind === "room_started") {
      const { data: members } = await admin
        .from("group_chat_members")
        .select("user_id")
        .eq("group_chat_id", chatId)
        .neq("user_id", userId);

      const recipients = (members || []).map((m) => m.user_id);
      const result = await sendBulkPushNotifications(
        recipients,
        NotificationTemplates.voiceRoomStarted(chatName, ownerRow.display_name || "The host", chatId),
      );
      return NextResponse.json({ ok: true, ...result });
    }

    if (kind === "promoted") {
      if (!targetUserId) {
        return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
      }
      await sendPushNotification({
        userId: targetUserId,
        ...NotificationTemplates.voiceRoomSpeaker(chatName, chatId),
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown kind" }, { status: 400 });
  } catch (error: any) {
    console.error("voice-notify error:", error);
    return NextResponse.json({ error: error.message || "Failed" }, { status: 500 });
  }
}
