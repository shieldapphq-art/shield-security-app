import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { supabase } from "../lib/supabase";

/**
 * Count of unread rows in the attention inbox for the signed-in user.
 *
 * Kept separate from unread chat messages: an SOS landing in the inbox and a
 * message in mission control are different kinds of "something needs you", and
 * the agency shell shows them on the same tab. Refreshes on screen focus and
 * increments live so a badge appears without the user pulling to refresh.
 */
export function useUnreadNotifications(userId: string | null): {
  unread: number;
  refresh: () => void;
} {
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(async () => {
    if (!supabase || !userId) {
      setUnread(0);
      return;
    }
    const { count } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    setUnread(count ?? 0);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (!supabase || !userId) return;
    const sb = supabase;

    const channel = sb
      .channel(`unread-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => setUnread((prev) => prev + 1),
      )
      .subscribe();

    return () => {
      sb.removeChannel(channel);
    };
  }, [userId]);

  return { unread, refresh };
}
