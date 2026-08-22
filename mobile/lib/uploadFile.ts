/**
 * Reading a picked file so it can be uploaded to Supabase Storage.
 *
 * Do not reach for `await (await fetch(uri)).blob()` here. In React Native that
 * Blob is a thin handle around a native file, and the Supabase client
 * serialises it to nothing: the upload reports success, the row gets its public
 * URL, and the object sitting in the bucket is 0 bytes. Every photo and
 * document ever uploaded from the phone was empty because of it, and nothing
 * surfaced an error. Read the bytes off disk instead.
 */

import { File } from "expo-file-system";

export type PickedFile = {
  bytes: Uint8Array;
  /** Bytes on disk — check limits against this, not against a Blob. */
  size: number;
};

export async function readPickedFile(uri: string): Promise<PickedFile> {
  const bytes = await new File(uri).bytes();
  if (bytes.byteLength === 0) {
    throw new Error(
      "That file read back empty. Pick it again, or choose a different file.",
    );
  }
  return { bytes, size: bytes.byteLength };
}

/** "10 MB" — for size-limit messages. */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}
