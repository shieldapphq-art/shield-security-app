/**
 * Stage + upload passport / driving licence for founder KYC.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { readPickedFile } from "./uploadFile";

export type IdDocKind = "passport" | "driving_license";

export type StagedIdDoc = {
  uri: string;
  name: string;
  mimeType: string;
  kind: IdDocKind;
};

export async function uploadIdentityDocument(
  supabase: SupabaseClient,
  authUserId: string,
  staged: StagedIdDoc,
): Promise<void> {
  const ext = staged.name.includes(".")
    ? staged.name.split(".").pop()
    : staged.mimeType.includes("pdf")
      ? "pdf"
      : "jpg";
  const fileName = `${authUserId}/${Date.now()}-id.${ext}`;
  const { bytes, size } = await readPickedFile(staged.uri);

  const { error: uploadError } = await supabase.storage
    .from("documents")
    .upload(fileName, bytes, {
      contentType: staged.mimeType || "application/octet-stream",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message);

  const {
    data: { publicUrl },
  } = supabase.storage.from("documents").getPublicUrl(fileName);

  const title =
    staged.kind === "passport" ? "Passport" : "Driving licence";

  const { error: insertError } = await supabase.from("user_documents").insert({
    user_id: authUserId,
    document_type: staged.kind,
    title,
    file_url: publicUrl,
    file_name: staged.name,
    file_size: size,
    mime_type: staged.mimeType,
  });
  if (insertError) throw new Error(insertError.message);
}
