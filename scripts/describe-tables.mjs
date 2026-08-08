/**
 * Print the real columns of one or more tables.
 *
 * Reads PostgREST's OpenAPI spec rather than a sample row, so empty tables
 * report their columns too.
 *
 *   node scripts/describe-tables.mjs bookings shifts
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const env = Object.fromEntries(
  readFileSync(join(ROOT, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`, {
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
});
const spec = await res.json();

for (const table of process.argv.slice(2)) {
  const def = spec.definitions?.[table];
  console.log(`\n── ${table} ──`);
  if (!def) {
    console.log("  table does not exist");
    continue;
  }
  for (const [col, meta] of Object.entries(def.properties ?? {})) {
    const required = (def.required ?? []).includes(col) ? " NOT NULL" : "";
    console.log(`  ${col.padEnd(28)} ${meta.format ?? meta.type ?? ""}${required}`);
  }
}
