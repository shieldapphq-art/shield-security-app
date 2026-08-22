"use client";

import { useEffect, useState } from "react";
import { useSupabase } from "@/hooks/useSupabase";
import { getLiveVoiceChatIds, subscribeToLiveSessions } from "@/lib/db/groupCalls";

/**
 * The set of chat ids that currently have a live voice room, kept fresh via
 * realtime. Used to badge Mission Control chat rows so a live room is
 * discoverable without opening each chat.
 */
export function useLiveVoiceChats(chatIds: string[]): Set<string> {
  const supabase = useSupabase();
  const [liveIds, setLiveIds] = useState<Set<string>>(new Set());
  const key = chatIds.join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    const refresh = async () => {
      const set = await getLiveVoiceChatIds(supabase, ids);
      if (!cancelled) setLiveIds(set);
    };
    void refresh();
    const unsub = subscribeToLiveSessions(supabase, () => void refresh());
    return () => {
      cancelled = true;
      unsub();
    };
  }, [supabase, key]);

  return liveIds;
}
