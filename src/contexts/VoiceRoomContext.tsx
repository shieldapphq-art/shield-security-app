"use client";

/**
 * App-level owner of the Mission Control voice room on web.
 *
 * The media client, the joined session and the participant roster live here —
 * above any single page — so switching chats or navigating around the dashboard
 * no longer drops you from a room. The in-chat panel and the global mini-bar are
 * both thin consumers of this context.
 *
 * Who may publish is still decided server-side from the participant row; this
 * only reflects and requests state.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSupabase } from "@/hooks/useSupabase";
import {
  agoraUidFromUserId,
  demoteToListener,
  endGroupCall,
  getActiveParticipants,
  getLiveSession,
  joinGroupCall,
  leaveGroupCall,
  lowerHand,
  promoteToSpeaker,
  raiseHand,
  setParticipantMuted,
  startGroupCall,
  subscribeToVoiceRoom,
  voiceChannelName,
  type GroupCallParticipant,
  type VoiceRole,
} from "@/lib/db/groupCalls";
import { AgoraVoiceClient, fetchAgoraToken } from "@/lib/calling/agoraClient";

interface VoiceRoomContextValue {
  joinedChatId: string | null;
  sessionId: string | null;
  myRole: VoiceRole | null;
  muted: boolean;
  participants: GroupCallParticipant[];
  speakingUids: Set<number>;
  busy: boolean;
  error: string | null;
  userId: string | null;
  start: (chatId: string) => Promise<void>;
  join: (chatId: string, sessionId: string) => Promise<void>;
  leave: () => Promise<void>;
  end: () => Promise<void>;
  toggleMute: () => void;
  raiseHandAction: () => Promise<void>;
  lowerHandAction: () => Promise<void>;
  promote: (userId: string) => Promise<void>;
  demote: (userId: string) => Promise<void>;
}

const VoiceRoomContext = createContext<VoiceRoomContextValue | null>(null);

export function useVoiceRoom(): VoiceRoomContextValue {
  const ctx = useContext(VoiceRoomContext);
  if (!ctx) throw new Error("useVoiceRoom must be used within a VoiceRoomProvider");
  return ctx;
}

export function VoiceRoomProvider({ children }: { children: React.ReactNode }) {
  const supabase = useSupabase();

  const [userId, setUserId] = useState<string | null>(null);
  const [joinedChatId, setJoinedChatId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<VoiceRole | null>(null);
  const [muted, setMuted] = useState(false);
  const [participants, setParticipants] = useState<GroupCallParticipant[]>([]);
  const [speakingUids, setSpeakingUids] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientRef = useRef<AgoraVoiceClient | null>(null);
  const chatIdRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const roleRef = useRef<VoiceRole | null>(null);
  const mutedRef = useRef(false);
  const unsubRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, [supabase]);

  const notifyServer = useCallback(
    async (body: { chatId: string; kind: "room_started" | "promoted"; targetUserId?: string }) => {
      try {
        const { data } = await supabase.auth.getSession();
        const accessToken = data.session?.access_token;
        await fetch("/api/mission-control/voice-notify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify(body),
        });
      } catch {
        // best effort
      }
    },
    [supabase],
  );

  const clearState = useCallback(() => {
    unsubRef.current?.();
    unsubRef.current = null;
    chatIdRef.current = null;
    sessionIdRef.current = null;
    roleRef.current = null;
    mutedRef.current = false;
    setJoinedChatId(null);
    setSessionId(null);
    setMyRole(null);
    setMuted(false);
    setParticipants([]);
    setSpeakingUids(new Set());
  }, []);

  const teardownMedia = useCallback(async () => {
    await clientRef.current?.leave();
    clientRef.current = null;
  }, []);

  const reconcilePublish = useCallback(
    async (role: VoiceRole) => {
      const client = clientRef.current;
      const chatId = chatIdRef.current;
      const sid = sessionIdRef.current;
      if (!client || !chatId || !sid || !userId) return;
      const shouldPublish = role !== "listener";
      if (shouldPublish === client.isPublishing()) return;
      const tok = await fetchAgoraToken(supabase, {
        channelName: voiceChannelName(chatId),
        uid: agoraUidFromUserId(userId),
        sessionId: sid,
      });
      await client.setCanPublish(shouldPublish, tok.token);
      if (shouldPublish) client.setMuted(mutedRef.current);
    },
    [supabase, userId],
  );

  // Watch the joined room: refresh roster, reconcile our own role, and tear down
  // if the session ends underneath us.
  const watchRoom = useCallback(
    (chatId: string) => {
      unsubRef.current?.();
      const handle = async () => {
        const live = await getLiveSession(supabase, chatId);
        if (!live) {
          await teardownMedia();
          clearState();
          return;
        }
        const rows = await getActiveParticipants(supabase, live.id);
        setParticipants(rows);
        const mine = userId ? rows.find((p) => p.user_id === userId) : undefined;
        if (mine && mine.role !== roleRef.current) {
          roleRef.current = mine.role;
          setMyRole(mine.role);
          await reconcilePublish(mine.role);
        }
      };
      const unsub = subscribeToVoiceRoom(supabase, chatId, () => void handle());
      // Backstop poll: session-table realtime can be flaky, so guarantee we tear
      // down within a few seconds when the host ends the room elsewhere.
      const interval = setInterval(() => void handle(), 12000);
      unsubRef.current = () => {
        unsub();
        clearInterval(interval);
      };
      void handle();
    },
    [supabase, userId, reconcilePublish, teardownMedia, clearState],
  );

  const connect = useCallback(
    async (chatId: string, sid: string, role: VoiceRole) => {
      if (!userId) throw new Error("Not signed in");
      const uid = agoraUidFromUserId(userId);
      const tok = await fetchAgoraToken(supabase, {
        channelName: voiceChannelName(chatId),
        uid,
        sessionId: sid,
      });

      const client = new AgoraVoiceClient();
      client.onSpeaking = (uids) => {
        const meUid = agoraUidFromUserId(userId);
        setSpeakingUids(new Set(uids.map((u) => (u === 0 ? meUid : u))));
      };
      client.onTokenWillExpire = async () => {
        const chat = chatIdRef.current;
        const session = sessionIdRef.current;
        if (!chat || !session) return null;
        const fresh = await fetchAgoraToken(supabase, {
          channelName: voiceChannelName(chat),
          uid,
          sessionId: session,
        });
        return fresh.token;
      };

      await client.join({
        appId: tok.appId,
        channel: tok.channelName,
        token: tok.token,
        uid,
        canPublish: tok.role === "publisher",
      });

      clientRef.current = client;
      chatIdRef.current = chatId;
      sessionIdRef.current = sid;
      roleRef.current = role;
      mutedRef.current = false;
      setJoinedChatId(chatId);
      setSessionId(sid);
      setMyRole(role);
      setMuted(false);
      watchRoom(chatId);
    },
    [supabase, userId, watchRoom],
  );

  const start = useCallback(
    async (chatId: string) => {
      if (busy || !userId) return;
      setBusy(true);
      setError(null);
      try {
        const { sessionId: sid, error: startErr } = await startGroupCall(supabase, chatId);
        if (startErr || !sid) {
          setError(startErr || "Could not start the room");
          return;
        }
        void notifyServer({ chatId, kind: "room_started" });
        await connect(chatId, sid, "host");
      } catch (e: any) {
        setError(e?.message || "Could not start the room");
      } finally {
        setBusy(false);
      }
    },
    [busy, userId, supabase, notifyServer, connect],
  );

  const join = useCallback(
    async (chatId: string, sid: string) => {
      if (busy || !userId) return;
      setBusy(true);
      setError(null);
      try {
        const { role, error: joinErr } = await joinGroupCall(supabase, sid);
        if (joinErr || !role) {
          setError(joinErr || "Could not join the room");
          return;
        }
        await connect(chatId, sid, role);
      } catch (e: any) {
        setError(e?.message || "Could not join the room");
      } finally {
        setBusy(false);
      }
    },
    [busy, userId, supabase, connect],
  );

  const leave = useCallback(async () => {
    const sid = sessionIdRef.current;
    const wasHost = roleRef.current === "host";
    await teardownMedia();
    if (sid) {
      // A host leaving ends the room for everyone (Clubhouse-style).
      if (wasHost) await endGroupCall(supabase, sid);
      else await leaveGroupCall(supabase, sid);
    }
    clearState();
  }, [supabase, teardownMedia, clearState]);

  const end = useCallback(async () => {
    const sid = sessionIdRef.current;
    await teardownMedia();
    if (sid) await endGroupCall(supabase, sid);
    clearState();
  }, [supabase, teardownMedia, clearState]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    clientRef.current?.setMuted(next);
    const sid = sessionIdRef.current;
    if (sid && userId) void setParticipantMuted(supabase, sid, userId, next);
  }, [supabase, userId]);

  const raiseHandAction = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (sid) await raiseHand(supabase, sid);
  }, [supabase]);

  const lowerHandAction = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (sid) await lowerHand(supabase, sid);
  }, [supabase]);

  const promote = useCallback(
    async (targetUserId: string) => {
      const sid = sessionIdRef.current;
      const chatId = chatIdRef.current;
      if (!sid) return;
      await promoteToSpeaker(supabase, sid, targetUserId);
      if (chatId) void notifyServer({ chatId, kind: "promoted", targetUserId });
    },
    [supabase, notifyServer],
  );

  const demote = useCallback(
    async (targetUserId: string) => {
      const sid = sessionIdRef.current;
      if (sid) await demoteToListener(supabase, sid, targetUserId);
    },
    [supabase],
  );

  // Host-left / tab-close safety: end the room if the host disappears, otherwise
  // just leave. Best effort on unload; in-app navigation runs it cleanly.
  useEffect(() => {
    const handleUnload = () => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      if (roleRef.current === "host") void endGroupCall(supabase, sid);
      else void leaveGroupCall(supabase, sid);
    };
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("pagehide", handleUnload);
      handleUnload();
      void clientRef.current?.leave();
    };
  }, [supabase]);

  return (
    <VoiceRoomContext.Provider
      value={{
        joinedChatId,
        sessionId,
        myRole,
        muted,
        participants,
        speakingUids,
        busy,
        error,
        userId,
        start,
        join,
        leave,
        end,
        toggleMute,
        raiseHandAction,
        lowerHandAction,
        promote,
        demote,
      }}
    >
      {children}
    </VoiceRoomContext.Provider>
  );
}
