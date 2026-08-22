/**
 * Resolving profile photos for a list of people.
 *
 * Portraits live on `profiles.avatar_url`, not on `personnel`. Asking PostgREST
 * for `personnel.avatar_url` fails the whole request rather than returning null
 * for that one field, so the lookup has to happen separately.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase as defaultClient } from "./supabase";

type OwnerRow = { user_id?: string | null; avatar_url?: string | null };

/** Maps both `profiles.id` and `profiles.user_id` to the photo, since older rows key one way and newer rows the other. */
export async function avatarUrlsByOwnerId(
  supabase: SupabaseClient,
  ownerIds: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(ownerIds.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, string>();
  if (ids.length === 0) return map;

  // profile_cards, not profiles: RLS on profiles only returns your own row, so
  // reading it here gave every other person a null photo and no error.
  const [byId, byUserId] = await Promise.all([
    supabase.from("profile_cards").select("id, user_id, avatar_url").in("id", ids),
    supabase.from("profile_cards").select("id, user_id, avatar_url").in("user_id", ids),
  ]);

  for (const row of [...((byId.data as any[]) ?? []), ...((byUserId.data as any[]) ?? [])]) {
    if (!row?.avatar_url) continue;
    if (row.id) map.set(row.id, row.avatar_url);
    if (row.user_id) map.set(row.user_id, row.avatar_url);
  }
  return map;
}

/** Attaches `avatar_url` to rows that carry a `user_id`. */
export async function withAvatarUrls<T extends OwnerRow>(
  rows: T[],
  supabase: SupabaseClient | null = defaultClient,
): Promise<(T & { avatar_url: string | null })[]> {
  if (!supabase || rows.length === 0) {
    return rows.map((row) => ({ ...row, avatar_url: row.avatar_url ?? null }));
  }

  const avatars = await avatarUrlsByOwnerId(
    supabase,
    rows.map((row) => row.user_id),
  );

  return rows.map((row) => ({
    ...row,
    avatar_url: (row.user_id ? avatars.get(row.user_id) : null) ?? row.avatar_url ?? null,
  }));
}
