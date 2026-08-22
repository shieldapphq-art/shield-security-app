import type { SupabaseClient } from "@supabase/supabase-js";
import { formatFileSize, readPickedFile } from "./uploadFile";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export async function uploadProfileAvatar(
  supabase: SupabaseClient,
  params: {
    userId: string;
    profileId: string;
    uri: string;
    mimeType?: string;
  },
): Promise<string> {
  const { userId, profileId, uri, mimeType = "image/jpeg" } = params;

  const { bytes, size } = await readPickedFile(uri);
  if (size > MAX_AVATAR_BYTES) {
    throw new Error(
      `Image must be under ${formatFileSize(MAX_AVATAR_BYTES)} — that one is ${formatFileSize(size)}.`,
    );
  }

  const ext =
    mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";
  const path = `${userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(path, bytes, { cacheControl: "3600", upsert: true, contentType: mimeType });
  if (uploadError) throw uploadError;

  const {
    data: { publicUrl },
  } = supabase.storage.from("avatars").getPublicUrl(path);

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ avatar_url: publicUrl })
    .or(`id.eq.${profileId},user_id.eq.${userId}`);

  if (profileError) throw profileError;

  return publicUrl;
}
