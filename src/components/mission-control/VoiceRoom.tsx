"use client";

/**
 * Clubhouse-style voice room panel for a Mission Control chat.
 *
 * This is a thin view over VoiceRoomContext (which owns the media + joined
 * session app-wide). The panel shows the room for the *currently viewed* chat:
 * a Start button for the owner, a Join banner when a room is live, and the full
 * stage/audience UI once you're in it. Switching chats no longer drops the room.
 */

import { useCallback, useEffect, useState } from "react";
import { useSupabase } from "@/hooks/useSupabase";
import { useVoiceRoom } from "@/contexts/VoiceRoomContext";
import {
  agoraUidFromUserId,
  getActiveParticipants,
  getLiveSession,
  subscribeToVoiceRoom,
  type GroupCallParticipant,
  type GroupCallSession,
} from "@/lib/db/groupCalls";

interface VoiceRoomMember {
  user_id: string;
  display_name: string | null;
  role: string;
  avatar_url?: string | null;
}

interface VoiceRoomProps {
  chatId: string;
  userId: string | null;
  isOwner: boolean;
  members: VoiceRoomMember[];
}

/** Profile photo when we have one, initial fallback otherwise. */
function Avatar({
  url,
  name,
  className,
  textClassName,
}: {
  url: string | null;
  name: string;
  className: string;
  textClassName: string;
}) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} className={`${className} object-cover`} />;
  }
  return (
    <div className={`${className} flex items-center justify-center`}>
      <span className={textClassName}>{(name || "?")[0].toUpperCase()}</span>
    </div>
  );
}

export function VoiceRoom({ chatId, userId, isOwner, members }: VoiceRoomProps) {
  const supabase = useSupabase();
  const room = useVoiceRoom();

  // Room state for the chat currently on screen (independent of what we joined).
  const [session, setSession] = useState<GroupCallSession | null>(null);
  const [localParticipants, setLocalParticipants] = useState<GroupCallParticipant[]>([]);
  const [showTip, setShowTip] = useState(false);

  const joinedHere = room.joinedChatId === chatId;
  const participants = joinedHere ? room.participants : localParticipants;
  const myRole = joinedHere ? room.myRole : null;

  const nameFor = useCallback(
    (uid: string) => members.find((m) => m.user_id === uid)?.display_name || "Team member",
    [members],
  );
  const avatarFor = useCallback(
    (uid: string) => members.find((m) => m.user_id === uid)?.avatar_url || null,
    [members],
  );

  const refresh = useCallback(async () => {
    const live = await getLiveSession(supabase, chatId);
    setSession(live);
    if (!live) {
      setLocalParticipants([]);
      return;
    }
    setLocalParticipants(await getActiveParticipants(supabase, live.id));
  }, [supabase, chatId]);

  useEffect(() => {
    void refresh();
    const unsub = subscribeToVoiceRoom(supabase, chatId, () => void refresh());
    // Backstop: session-table realtime can be flaky, so poll while mounted so a
    // room that ended elsewhere clears here within a few seconds.
    const interval = setInterval(() => void refresh(), 12000);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, [chatId, supabase, refresh]);

  // When our joined room changes (e.g. we just ended/left), re-read the viewed
  // chat so the banner reflects the new state without waiting on realtime.
  useEffect(() => {
    void refresh();
  }, [room.joinedChatId, refresh]);

  // First-run explainer for listeners.
  const TIP_KEY = "vr_tip_seen_v1";
  useEffect(() => {
    if (myRole === "listener" && typeof window !== "undefined") {
      setShowTip(window.localStorage.getItem(TIP_KEY) !== "1");
    }
  }, [myRole]);

  const dismissTip = () => {
    setShowTip(false);
    if (typeof window !== "undefined") window.localStorage.setItem(TIP_KEY, "1");
  };

  // ---- Derived ----
  const speakers = participants.filter((p) => p.role === "host" || p.role === "speaker");
  const listeners = participants.filter((p) => p.role === "listener");
  const raisedHands = listeners
    .filter((p) => p.hand_raised_at)
    .sort((a, b) => (a.hand_raised_at! < b.hand_raised_at! ? -1 : 1));
  const myHandRaised = Boolean(participants.find((p) => p.user_id === userId)?.hand_raised_at);

  const toggleHand = () => (myHandRaised ? room.lowerHandAction() : room.raiseHandAction());

  // ---- Rendering ----

  // No live room: owner can start one, others see nothing.
  if (!session && !joinedHere) {
    if (!isOwner) return null;
    return (
      <div className="mt-3 flex items-center justify-between rounded-lg border border-white/10 bg-zinc-900/60 px-3 py-2">
        <span className="text-sm text-zinc-400">Start a voice room for the team</span>
        <button
          onClick={() => room.start(chatId)}
          disabled={room.busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 transition"
        >
          🎙️ {room.busy ? "Starting..." : "Start voice room"}
        </button>
      </div>
    );
  }

  // Live room, not joined here: banner with a join button.
  if (!joinedHere) {
    return (
      <div className="mt-3 flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
        <span className="flex items-center gap-2 text-sm text-emerald-100">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          Voice room live · {localParticipants.length} in room
        </span>
        <button
          onClick={() => session && room.join(chatId, session.id)}
          disabled={room.busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 transition"
        >
          {room.busy ? "Joining..." : "Join"}
        </button>
      </div>
    );
  }

  // Joined: the full room panel.
  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-zinc-900/70 p-3">
      <div className="mb-3 flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-semibold text-white">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          Voice room
        </span>
        <div className="flex items-center gap-2">
          {myRole === "listener" && (
            <button
              onClick={() => setShowTip((v) => !v)}
              title="How the voice room works"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white hover:bg-white/15 transition"
            >
              ?
            </button>
          )}
          {myRole !== "listener" && (
            <button
              onClick={room.toggleMute}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                room.muted ? "bg-red-500/20 text-red-300" : "bg-white/10 text-white hover:bg-white/15"
              }`}
            >
              {room.muted ? "🔇 Unmute" : "🎙️ Mute"}
            </button>
          )}
          {isOwner ? (
            <button
              onClick={room.end}
              className="rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/30 transition"
            >
              End room
            </button>
          ) : (
            <button
              onClick={room.leave}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 transition"
            >
              Leave
            </button>
          )}
        </div>
      </div>

      {room.error && <p className="mb-2 text-xs text-red-400">{room.error}</p>}

      {/* First-run explainer for listeners */}
      {myRole === "listener" && showTip && (
        <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-xs font-semibold text-emerald-200">How the voice room works</p>
            <button
              onClick={dismissTip}
              className="rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600 transition"
            >
              Got it
            </button>
          </div>
          <ul className="space-y-1 text-[11px] leading-snug text-emerald-50/90">
            <li>🎧 You&apos;ve joined as a listener — you can hear the host.</li>
            <li>✋ Tap <span className="font-semibold">Raise hand to speak</span> to ask for the mic.</li>
            <li>🎙️ When the host brings you up, your mic turns on and you can talk.</li>
          </ul>
        </div>
      )}

      {/* Host hint so it's obvious how to bring people up */}
      {isOwner && (
        <p className="mb-3 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] leading-snug text-zinc-400">
          You&apos;re hosting. Tap{" "}
          <span className="font-semibold text-emerald-300">Make speaker</span> on a listener to give
          them the mic, or <span className="font-semibold text-zinc-300">Move to listener</span> to
          step someone back down.
        </p>
      )}

      {/* Host's raise-hand queue */}
      {isOwner && raisedHands.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
          <p className="mb-1.5 text-xs font-semibold text-amber-200">
            ✋ {raisedHands.length} {raisedHands.length === 1 ? "person wants" : "people want"} to
            speak
          </p>
          <div className="space-y-1.5">
            {raisedHands.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm text-amber-50">
                  <Avatar
                    url={avatarFor(p.user_id)}
                    name={nameFor(p.user_id)}
                    className="h-6 w-6 rounded-full bg-zinc-700"
                    textClassName="text-[11px] font-semibold text-zinc-100"
                  />
                  {nameFor(p.user_id)}
                </span>
                <button
                  onClick={() => room.promote(p.user_id)}
                  className="shrink-0 rounded-md bg-emerald-500 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-600 transition"
                >
                  ↑ Bring up
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Speakers — the stage */}
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
        On stage · {speakers.length}
      </p>
      <div className="mb-4 grid grid-cols-4 gap-3 sm:grid-cols-5">
        {speakers.map((p) => {
          const speaking = room.speakingUids.has(agoraUidFromUserId(p.user_id));
          return (
            <div key={p.user_id} className="flex flex-col items-center text-center">
              <div className="relative">
                <Avatar
                  url={avatarFor(p.user_id)}
                  name={nameFor(p.user_id)}
                  className={`h-14 w-14 rounded-full bg-purple-500 text-lg font-semibold text-white ring-2 transition ${
                    speaking ? "ring-emerald-400" : "ring-transparent"
                  }`}
                  textClassName="text-lg font-semibold text-white"
                />
                {p.is_muted && (
                  <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-[10px]">
                    🔇
                  </span>
                )}
              </div>
              <span className="mt-1.5 max-w-full truncate text-xs font-medium text-white">
                {nameFor(p.user_id)}
              </span>
              {p.role === "host" ? (
                <span className="mt-0.5 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-300">
                  Host
                </span>
              ) : (
                <span className="mt-0.5 text-[10px] text-zinc-500">Speaker</span>
              )}
              {isOwner && p.role === "speaker" && (
                <button
                  onClick={() => room.demote(p.user_id)}
                  className="mt-1 text-[10px] text-zinc-400 underline-offset-2 hover:text-red-300 hover:underline"
                >
                  Move to listener
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Listeners — the audience */}
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
        Listening · {listeners.length}
      </p>
      {listeners.length === 0 ? (
        <span className="text-xs text-zinc-600">No listeners yet</span>
      ) : (
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
          {listeners.map((p) => (
            <div key={p.user_id} className="flex flex-col items-center text-center">
              <div className="relative">
                <Avatar
                  url={avatarFor(p.user_id)}
                  name={nameFor(p.user_id)}
                  className="h-12 w-12 rounded-full bg-zinc-700"
                  textClassName="text-base font-medium text-zinc-200"
                />
                {p.hand_raised_at && (
                  <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/90 text-[10px]">
                    ✋
                  </span>
                )}
              </div>
              <span className="mt-1.5 max-w-full truncate text-xs text-zinc-300">
                {nameFor(p.user_id)}
              </span>
              {isOwner && (
                <button
                  onClick={() => room.promote(p.user_id)}
                  className="mt-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25 transition"
                >
                  Make speaker
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Listener's own raise-hand control */}
      {myRole === "listener" && (
        <button
          onClick={toggleHand}
          className={`mt-4 w-full rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
            myHandRaised
              ? "bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
              : "bg-emerald-500 text-white hover:bg-emerald-600"
          }`}
        >
          {myHandRaised ? "✋ Hand raised — waiting for the host (tap to lower)" : "✋ Raise hand to speak"}
        </button>
      )}
    </div>
  );
}
