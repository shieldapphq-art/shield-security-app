/**
 * Profile helpers for OAuth flows — kept separate from oauth.ts so the root
 * layout can import this without loading @react-native-google-signin (which
 * crashes on builds that don't include the native module, e.g. Expo Go).
 */

import { supabase } from "./supabase";

/**
 * True once this user has finished role onboarding.
 *
 * Profiles may be keyed by `user_id` OR by `id = auth.uid()` (0001/0003 dual
 * shape). A venue / agency / personnel row also means onboarding is done —
 * never bounce those accounts back to the role picker after login.
 */
export async function hasCompletedProfile(userId: string): Promise<boolean> {
  if (!supabase) return false;

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, role")
    .or(`user_id.eq.${userId},id.eq.${userId}`)
    .maybeSingle();

  if (profileErr) {
    console.warn("[oauth] hasCompletedProfile profile query failed:", profileErr.message);
  }
  if (profile?.role) return true;

  // Ownership FKs may point at auth.uid() or at profiles.id.
  const ownerIds = [...new Set([userId, profile?.id].filter(Boolean))] as string[];

  const [venueRes, agencyRes, personnelRes] = await Promise.all([
    supabase.from("venues").select("id").in("user_id", ownerIds).limit(1).maybeSingle(),
    supabase.from("agencies").select("id").in("user_id", ownerIds).limit(1).maybeSingle(),
    supabase.from("personnel").select("id").in("user_id", ownerIds).limit(1).maybeSingle(),
  ]);

  return Boolean(venueRes.data?.id || agencyRes.data?.id || personnelRes.data?.id);
}
