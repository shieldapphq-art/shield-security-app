/**
 * Signup upload helpers — web ports of the mobile signup wizard's avatar and
 * identity-document uploads so founder review sees the same artefacts
 * regardless of which surface the account was created on.
 *
 * - Photo → `avatars` bucket + profiles.avatar_url
 * - Photo ID → `documents` bucket + a user_documents row (what the admin
 *   approval queue reads)
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type IdDocKind = "passport" | "driving_license";

function fileExt(file: File, fallback: string): string {
  const fromName = file.name.includes(".") ? file.name.split(".").pop() : null;
  if (fromName) return fromName.toLowerCase();
  if (file.type.includes("pdf")) return "pdf";
  if (file.type.includes("png")) return "png";
  return fallback;
}

/** Upload the profile/venue photo and point profiles.avatar_url at it. */
export async function uploadSignupAvatar(
  supabase: SupabaseClient,
  userId: string,
  file: File,
): Promise<void> {
  const path = `${userId}/avatar-${Date.now()}.${fileExt(file, "jpg")}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(path, file, { cacheControl: "3600", upsert: true });
  if (uploadError) throw new Error(uploadError.message);

  const {
    data: { publicUrl },
  } = supabase.storage.from("avatars").getPublicUrl(path);

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ avatar_url: publicUrl })
    .eq("id", userId);
  if (profileError) throw new Error(profileError.message);
}

/** Upload passport / driving licence for founder KYC (documents bucket + user_documents). */
export async function uploadIdentityDocument(
  supabase: SupabaseClient,
  userId: string,
  file: File,
  kind: IdDocKind,
): Promise<void> {
  const path = `${userId}/${Date.now()}-id.${fileExt(file, "jpg")}`;

  const { error: uploadError } = await supabase.storage
    .from("documents")
    .upload(path, file, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message);

  const {
    data: { publicUrl },
  } = supabase.storage.from("documents").getPublicUrl(path);

  const { error: insertError } = await supabase.from("user_documents").insert({
    user_id: userId,
    document_type: kind,
    title: kind === "passport" ? "Passport" : "Driving licence",
    file_url: publicUrl,
    file_name: file.name,
    file_size: file.size,
    mime_type: file.type,
  });
  if (insertError) throw new Error(insertError.message);
}
