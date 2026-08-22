"use client";

/**
 * Global "you're in a voice room" bar. Stays visible across the dashboard while
 * a room is joined so you can mute or leave from anywhere, not just the chat you
 * joined from. Renders nothing when you're not in a room.
 */

import { useVoiceRoom } from "@/contexts/VoiceRoomContext";

export function VoiceRoomBar() {
  const room = useVoiceRoom();
  if (!room.joinedChatId) return null;

  const speakers = room.participants.filter((p) => p.role === "host" || p.role === "speaker").length;
  const inRoom = room.participants.length;
  const isHost = room.myRole === "host";
  const canSpeak = room.myRole !== "listener";

  return (
    <div className="fixed bottom-4 left-4 z-40 lg:left-72">
      <div className="flex items-center gap-3 rounded-full border border-emerald-500/40 bg-zinc-900/95 px-3 py-2 shadow-lg shadow-black/40 backdrop-blur">
        <span className="flex items-center gap-2 text-xs font-semibold text-emerald-100">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          In voice room
        </span>
        <span className="hidden text-[11px] text-zinc-400 sm:inline">
          {speakers} on stage · {inRoom} in room
        </span>

        {canSpeak && (
          <button
            onClick={room.toggleMute}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              room.muted ? "bg-red-500/20 text-red-300" : "bg-white/10 text-white hover:bg-white/15"
            }`}
          >
            {room.muted ? "🔇 Unmute" : "🎙️ Mute"}
          </button>
        )}

        <button
          onClick={isHost ? room.end : room.leave}
          className="rounded-full bg-red-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-600 transition"
        >
          {isHost ? "End" : "Leave"}
        </button>
      </div>
    </div>
  );
}
