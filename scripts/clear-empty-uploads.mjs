/**
 * Find uploads that landed in storage as 0-byte files and clear the references
 * to them.
 *
 * Mobile uploads used to hand React Native's Blob straight to the Supabase
 * client, which wrote an empty object while still reporting success. The rows
 * kept a perfectly valid-looking public URL, so the apps render a broken image
 * instead of falling back to initials.
 *
 * Default is a dry run.
 *
 *   node scripts/clear-empty-uploads.mjs                 report only
 *   node scripts/clear-empty-uploads.mjs --apply         null the broken avatar references
 *   node scripts/clear-empty-uploads.mjs --apply --delete-files
 *                                                       also bin the empty objects
 */

import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APPLY = process.argv.includes("--apply");
const DELETE_FILES = process.argv.includes("--delete-files");

if (!URL || !KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function listBucket(bucket, prefix = "") {
  const res = await fetch(`${URL}/storage/v1/object/list/${bucket}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ prefix, limit: 1000, sortBy: { column: "name", order: "asc" } }),
  });
  const items = await res.json();
  if (!Array.isArray(items)) return [];

  const files = [];
  for (const item of items) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    // A null id means it's a folder, so walk into it.
    if (item.id === null) files.push(...(await listBucket(bucket, path)));
    else files.push({ path, size: item.metadata?.size ?? 0 });
  }
  return files;
}

const emptyByBucket = new Map();
for (const bucket of ["avatars", "verification-documents", "documents", "insurance"]) {
  const files = await listBucket(bucket);
  const empty = files.filter((f) => f.size === 0);
  emptyByBucket.set(bucket, empty);
  console.log(`${bucket}: ${files.length} files, ${empty.length} empty`);
}

const emptyPaths = new Set(
  [...emptyByBucket.entries()].flatMap(([bucket, files]) =>
    files.map((f) => `${bucket}/${f.path}`),
  ),
);

const pointsAtEmptyFile = (url) => {
  if (!url) return false;
  const marker = "/storage/v1/object/public/";
  const at = url.indexOf(marker);
  if (at === -1) return false;
  return emptyPaths.has(decodeURIComponent(url.slice(at + marker.length).split("?")[0]));
};

const profiles = await (
  await fetch(`${URL}/rest/v1/profiles?select=id,display_name,avatar_url&avatar_url=not.is.null`, {
    headers,
  })
).json();

const broken = profiles.filter((p) => pointsAtEmptyFile(p.avatar_url));
console.log(`\nprofiles with an avatar pointing at an empty file: ${broken.length}/${profiles.length}`);
for (const p of broken) console.log(`  ${p.display_name ?? p.id}`);

const docs = await (
  await fetch(`${URL}/rest/v1/verification_documents?select=id,document_type,file_url,status`, {
    headers,
  })
).json();
const brokenDocs = Array.isArray(docs) ? docs.filter((d) => pointsAtEmptyFile(d.file_url)) : [];
console.log(`\nverification documents with an empty file: ${brokenDocs.length}`);
for (const d of brokenDocs) console.log(`  ${d.document_type} (${d.status})`);

if (!APPLY) {
  console.log("\nDry run. Re-run with --apply to clear the broken avatar references.");
  process.exit(0);
}

for (const p of broken) {
  const res = await fetch(`${URL}/rest/v1/profiles?id=eq.${p.id}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({ avatar_url: null }),
  });
  console.log(`cleared avatar for ${p.display_name ?? p.id}: HTTP ${res.status}`);
}

const REJECTION_REASON =
  "The uploaded file was empty because of an app bug — please re-upload this document.";

for (const doc of brokenDocs) {
  const res = await fetch(`${URL}/rest/v1/verification_documents?id=eq.${doc.id}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify({
      status: "rejected",
      rejection_reason: REJECTION_REASON,
      verified_at: null,
      verified_by: null,
    }),
  });
  console.log(`rejected ${doc.document_type}: HTTP ${res.status}`);
}

if (DELETE_FILES) {
  for (const [bucket, files] of emptyByBucket) {
    if (files.length === 0) continue;
    const res = await fetch(`${URL}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers,
      body: JSON.stringify({ prefixes: files.map((f) => f.path) }),
    });
    console.log(`deleted ${files.length} empty files from ${bucket}: HTTP ${res.status}`);
  }
} else {
  console.log("\nLeft the empty objects in storage. Pass --delete-files to bin them.");
}

console.log(
  "\nRejected documents keep their row and reason, so the guard is prompted to re-upload.",
);
