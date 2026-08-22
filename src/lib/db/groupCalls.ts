/**
 * Mission Control voice rooms — data layer over the group_call_* tables and the
 * SECURITY DEFINER RPCs from migration 0088. UI never writes these tables
 * directly; every state change (start, join, raise hand, promote, mute, end)
 * goes through an RPC so the server decides who is allowed to speak.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

type TypedSupabaseClient = SupabaseClient<any>;

export type VoiceRole = "host" | "speaker" | "listener";

export interface GroupCallSession {
  id: string;
  chat_id: string;
  started_by: string;
  status: "live" | "ended";
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface GroupCallParticipant {
  id: string;
  session_id: string;
  user_id: string;
  role: VoiceRole;
  hand_raised_at: string | null;
  is_muted: boolean;
  joined_at: string;
  left_at: string | null;
}

/** The Agora channel for a chat's voice room — matches the mobile convention. */
export function voiceChannelName(chatId: string): string {
  return `shield_group_${chatId}`;
}

/** Agora needs a numeric uid; derive a stable one from the auth user id. */
export function agoraUidFromUserId(userId: string): number {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash << 5) - hash + userId.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 2147483647;
}

/** The live room for a chat, if one is running. */
export async function getLiveSession(
  supabase: TypedSupabaseClient,
  chatId: string,
): Promise<GroupCallSession | null> {
  const { data } = await supabase
    .from("group_call_sessions")
    .select("*")
    .eq("chat_id", chatId)
    .eq("status", "live")
    .maybeSingle();
  return (data as GroupCallSession) ?? null;
}

/** Which of these chats currently have a live voice room (for list badges). */
export async function getLiveVoiceChatIds(
  supabase: TypedSupabaseClient,
  chatIds: string[],
): Promise<Set<string>> {
  const ids = [...new Set(chatIds.filter(Boolean))];
  if (ids.length === 0) return new Set();
  const { data } = await supabase
    .from("group_call_sessions")
    .select("chat_id")
    .eq("status", "live")
    .in("chat_id", ids);
  return new Set(((data as { chat_id: string }[]) ?? []).map((r) => r.chat_id));
}

/** Fire onChange whenever any voice-room session starts or ends (for badges). */
export function subscribeToLiveSessions(
  supabase: TypedSupabaseClient,
  onChange: () => void,
) {
  const channel = supabase
    .channel("voice_room_sessions")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "group_call_sessions" },
      () => onChange(),
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/** Everyone currently in the room (left_at IS NULL). */
export async function getActiveParticipants(
  supabase: TypedSupabaseClient,
  sessionId: string,
): Promise<GroupCallParticipant[]> {
  const { data } = await supabase
    .from("group_call_participants")
    .select("*")
    .eq("session_id", sessionId)
    .is("left_at", null)
    .order("joined_at", { ascending: true });
  return (data as GroupCallParticipant[]) ?? [];
}

export async function startGroupCall(
  supabase: TypedSupabaseClient,
  chatId: string,
): Promise<{ sessionId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc("start_group_call", { p_chat_id: chatId });
  return { sessionId: (data as string) ?? null, error: error?.message ?? null };
}

export async function joinGroupCall(
  supabase: TypedSupabaseClient,
  sessionId: string,
): Promise<{ role: VoiceRole | null; error: string | null }> {
  const { data, error } = await supabase.rpc("join_group_call", { p_session_id: sessionId });
  return { role: (data as VoiceRole) ?? null, error: error?.message ?? null };
}

export async function raiseHand(supabase: TypedSupabaseClient, sessionId: string) {
  return supabase.rpc("raise_hand", { p_session_id: sessionId });
}

export async function lowerHand(supabase: TypedSupabaseClient, sessionId: string) {
  return supabase.rpc("lower_hand", { p_session_id: sessionId });
}

export async function promoteToSpeaker(
  supabase: TypedSupabaseClient,
  sessionId: string,
  userId: string,
) {
  return supabase.rpc("promote_to_speaker", { p_session_id: sessionId, p_user_id: userId });
}

export async function demoteToListener(
  supabase: TypedSupabaseClient,
  sessionId: string,
  userId: string,
) {
  return supabase.rpc("demote_to_listener", { p_session_id: sessionId, p_user_id: userId });
}

export async function setParticipantMuted(
  supabase: TypedSupabaseClient,
  sessionId: string,
  userId: string,
  muted: boolean,
) {
  return supabase.rpc("set_participant_muted", {
    p_session_id: sessionId,
    p_user_id: userId,
    p_muted: muted,
  });
}

export async function leaveGroupCall(supabase: TypedSupabaseClient, sessionId: string) {
  return supabase.rpc("leave_group_call", { p_session_id: sessionId });
}

export async function endGroupCall(supabase: TypedSupabaseClient, sessionId: string) {
  return supabase.rpc("end_group_call", { p_session_id: sessionId });
}

/**
 * Subscribe to a chat's voice-room lifecycle (sessions) and its roster
 * (participants). Any change fires onChange; callers re-read the room. Keeping
 * this coarse avoids trying to reconcile partial payloads against Agora state.
 */
export function subscribeToVoiceRoom(
  supabase: TypedSupabaseClient,
  chatId: string,
  onChange: () => void,
) {
  const channel = supabase
    .channel(`voice_room:${chatId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "group_call_sessions", filter: `chat_id=eq.${chatId}` },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "group_call_participants" },
      () => onChange(),
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
