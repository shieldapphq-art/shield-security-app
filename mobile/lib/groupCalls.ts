/**
 * Mission Control voice rooms — mobile data layer over the group_call_* tables
 * and the SECURITY DEFINER RPCs from migration 0088. Mirrors
 * src/lib/db/groupCalls.ts so both apps speak to the same control plane.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<any>;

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

/** Agora channel for a chat's voice room — matches the web convention. */
export function voiceChannelName(chatId: string): string {
  return `shield_group_${chatId}`;
}

export async function getLiveSession(
  supabase: Client,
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
  supabase: Client,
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

/** Live rooms the current user can join (for the global invite banner). */
export async function getLiveVoiceInvites(
  supabase: Client,
  userId: string,
): Promise<
  { sessionId: string; chatId: string; chatName: string; startedAt: string; startedBy: string }[]
> {
  const { data: memberships } = await supabase
    .from("group_chat_members")
    .select("group_chat_id")
    .eq("user_id", userId);
  const chatIds = [...new Set((memberships ?? []).map((m: { group_chat_id: string }) => m.group_chat_id))];
  if (chatIds.length === 0) return [];

  const { data: sessions } = await supabase
    .from("group_call_sessions")
    .select("id, chat_id, started_at, started_by")
    .eq("status", "live")
    .in("chat_id", chatIds)
    .order("started_at", { ascending: false });
  if (!sessions?.length) return [];

  const sessionChatIds = [...new Set(sessions.map((s: { chat_id: string }) => s.chat_id))];
  const { data: chats } = await supabase
    .from("group_chats")
    .select("id, name")
    .in("id", sessionChatIds);
  const nameById = new Map(
    ((chats as { id: string; name: string }[]) ?? []).map((c) => [c.id, c.name]),
  );

  return (sessions as { id: string; chat_id: string; started_at: string; started_by: string }[]).map(
    (s) => ({
      sessionId: s.id,
      chatId: s.chat_id,
      chatName: nameById.get(s.chat_id) ?? "Mission chat",
      startedAt: s.started_at,
      startedBy: s.started_by,
    }),
  );
}

/** Fire onChange whenever any voice-room session starts or ends (for badges). */
export function subscribeToLiveSessions(
  supabase: Client,
  onChange: () => void,
  channelName = "voice_room_sessions",
) {
  const channel = supabase
    .channel(channelName)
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

export async function getActiveParticipants(
  supabase: Client,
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
  supabase: Client,
  chatId: string,
): Promise<{ sessionId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc("start_group_call", { p_chat_id: chatId });
  return { sessionId: (data as string) ?? null, error: error?.message ?? null };
}

export async function joinGroupCall(
  supabase: Client,
  sessionId: string,
): Promise<{ role: VoiceRole | null; error: string | null }> {
  const { data, error } = await supabase.rpc("join_group_call", { p_session_id: sessionId });
  return { role: (data as VoiceRole) ?? null, error: error?.message ?? null };
}

export async function raiseHand(supabase: Client, sessionId: string) {
  return supabase.rpc("raise_hand", { p_session_id: sessionId });
}

export async function lowerHand(supabase: Client, sessionId: string) {
  return supabase.rpc("lower_hand", { p_session_id: sessionId });
}

export async function promoteToSpeaker(supabase: Client, sessionId: string, userId: string) {
  return supabase.rpc("promote_to_speaker", { p_session_id: sessionId, p_user_id: userId });
}

export async function demoteToListener(supabase: Client, sessionId: string, userId: string) {
  return supabase.rpc("demote_to_listener", { p_session_id: sessionId, p_user_id: userId });
}

export async function setParticipantMuted(
  supabase: Client,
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

export async function leaveGroupCall(supabase: Client, sessionId: string) {
  return supabase.rpc("leave_group_call", { p_session_id: sessionId });
}

export async function endGroupCall(supabase: Client, sessionId: string) {
  return supabase.rpc("end_group_call", { p_session_id: sessionId });
}

/** Coarse subscription: any room/roster change re-reads state for this chat. */
export function subscribeToVoiceRoom(supabase: Client, chatId: string, onChange: () => void) {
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
