/**
 * Resolving profile photos for a list of people.
 *
 * Portraits live on `profiles.avatar_url`, but RLS on `profiles` only ever
 * returns your own row, so these read `profile_cards` — a view over the
 * shareable identity columns. Reading `profiles` here silently gave everyone
 * else a null photo.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

type ProfileAvatarRow = {
  id: string;
  user_id: string | null;
  avatar_url: string | null;
};

/**
 * Photos keyed by owner id. Both `profiles.id` and `profiles.user_id` are
 * mapped, because older rows key one way and newer rows the other.
 */
export async function avatarUrlsByOwnerId(
  supabase: SupabaseClient,
  ownerIds: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(ownerIds.filter((id): id is string => Boolean(id)))];
  const avatarByOwner = new Map<string, string>();
  if (ids.length === 0) return avatarByOwner;

  const [{ data: byId }, { data: byUserId }] = await Promise.all([
    supabase.from("profile_cards").select("id, user_id, avatar_url").in("id", ids),
    supabase.from("profile_cards").select("id, user_id, avatar_url").in("user_id", ids),
  ]);

  for (const row of [
    ...((byId as ProfileAvatarRow[]) ?? []),
    ...((byUserId as ProfileAvatarRow[]) ?? []),
  ]) {
    if (!row.avatar_url) continue;
    avatarByOwner.set(row.id, row.avatar_url);
    if (row.user_id) avatarByOwner.set(row.user_id, row.avatar_url);
  }

  return avatarByOwner;
}

/**
 * Resolve profile avatar URLs onto personnel rows (by personnel.user_id).
 *
 * Takes anything carrying a `user_id` rather than a full `Personnel`, so callers
 * can keep selecting only the columns they render.
 */
export async function enrichPersonnelWithAvatars<
  T extends { user_id: string | null },
>(
  supabase: SupabaseClient,
  personnel: T[],
): Promise<(T & { avatar_url: string | null })[]> {
  if (personnel.length === 0) return [];

  const avatarByOwner = await avatarUrlsByOwnerId(
    supabase,
    personnel.map((p) => p.user_id),
  );

  return personnel.map((p) => ({
    ...p,
    avatar_url: (p.user_id ? avatarByOwner.get(p.user_id) : null) ?? null,
  }));
}
