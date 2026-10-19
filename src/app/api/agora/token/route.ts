/**
 * Agora Token Server
 * Generates RTC tokens for secure voice/video calls
 *
 * POST /api/agora/token
 * Body: {
 *   channelName: string,
 *   uid: number,
 *   role?: 'publisher' | 'subscriber',
 *   sessionId?: string   // group voice room: the requested role is ignored and
 *                        // derived from group_call_participants so a listener
 *                        // can never obtain a publisher token
 * }
 */

import { NextRequest, NextResponse } from "next/server";
import { RtcTokenBuilder, RtcRole } from "agora-access-token";
import { createClient } from "@supabase/supabase-js";

const APP_ID = process.env.AGORA_APP_ID;
const APP_CERTIFICATE = process.env.AGORA_APP_CERTIFICATE;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const TOKEN_EXPIRATION_SECONDS = 3600;

/**
 * For a voice room, the source of truth for whether someone may publish is
 * their participant row, not whatever the client asked for. Returns "publisher"
 * for host/speaker, "subscriber" for a listener, and null if they are not in
 * the room (which the caller treats as forbidden).
 */
async function resolveGroupRole(
  sessionId: string,
  userId: string,
): Promise<"publisher" | "subscriber" | null> {
  const admin = createClient(supabaseUrl, supabaseServiceKey);
  const { data } = await admin
    .from("group_call_participants")
    .select("role")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!data) return null;
  return data.role === "host" || data.role === "speaker" ? "publisher" : "subscriber";
}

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
    // getUser() validates against the auth server; getSession() only decodes
    // the cookie locally and can be stale or spoofed.
    const { data: { user } } = await sb.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CALL_CHANNEL_RE = new RegExp(`^shield_call_(${UUID_RE})$`, "i");
const GROUP_CHANNEL_RE = new RegExp(`^shield_group_(${UUID_RE})$`, "i");

/**
 * Channel-level ACL for tokens minted without a sessionId. Every channel this
 * app uses follows a known naming scheme tied to a row we can check membership
 * on — anything else is refused, so a logged-in user can't mint publisher
 * tokens for arbitrary channels.
 */
async function mayJoinChannel(channelName: string, userId: string): Promise<boolean> {
  const admin = createClient(supabaseUrl, supabaseServiceKey);

  const callMatch = channelName.match(CALL_CHANNEL_RE);
  if (callMatch) {
    const { data } = await admin
      .from("calls")
      .select("id")
      .eq("id", callMatch[1])
      .or(`caller_user_id.eq.${userId},receiver_user_id.eq.${userId}`)
      .maybeSingle();
    return !!data;
  }

  const groupMatch = channelName.match(GROUP_CHANNEL_RE);
  if (groupMatch) {
    const { data } = await admin
      .from("group_chat_members")
      .select("id")
      .eq("group_chat_id", groupMatch[1])
      .eq("user_id", userId)
      .maybeSingle();
    return !!data;
  }

  return false;
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthUserId(request);
    if (!userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    if (!APP_ID || !APP_CERTIFICATE) {
      return NextResponse.json(
        { error: "Agora credentials not configured" },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { channelName, uid, role = "publisher", sessionId } = body;

    // Validate required fields
    if (!channelName) {
      return NextResponse.json(
        { error: "channelName is required" },
        { status: 400 }
      );
    }

    if (uid === undefined || uid === null) {
      return NextResponse.json(
        { error: "uid is required" },
        { status: 400 }
      );
    }

    // For a group voice room the grant is decided by the participant row, so a
    // listener cannot mint themselves a publisher token by asking for one.
    let effectiveRole: "publisher" | "subscriber" = role === "subscriber" ? "subscriber" : "publisher";
    if (sessionId) {
      const resolved = await resolveGroupRole(sessionId, userId);
      if (!resolved) {
        return NextResponse.json(
          { error: "You are not in this voice room" },
          { status: 403 }
        );
      }
      effectiveRole = resolved;
    } else if (!(await mayJoinChannel(channelName, userId))) {
      // No sessionId: the channel must follow a known scheme (1:1 call or
      // group chat) and the caller must be a member of it.
      return NextResponse.json(
        { error: "You are not a participant of this channel" },
        { status: 403 }
      );
    }

    // Determine Agora role
    const agoraRole = effectiveRole === "subscriber" ? RtcRole.SUBSCRIBER : RtcRole.PUBLISHER;

    // Calculate expiration time
    const currentTime = Math.floor(Date.now() / 1000);
    const privilegeExpireTime = currentTime + TOKEN_EXPIRATION_SECONDS;

    // Generate the token
    const token = RtcTokenBuilder.buildTokenWithUid(
      APP_ID,
      APP_CERTIFICATE,
      channelName,
      uid,
      agoraRole,
      privilegeExpireTime
    );

    return NextResponse.json({
      token,
      appId: APP_ID,
      channelName,
      uid,
      role: effectiveRole,
      expiresAt: privilegeExpireTime,
    });
  } catch (error: any) {
    console.error("Agora token generation error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate token" },
      { status: 500 }
    );
  }
}

