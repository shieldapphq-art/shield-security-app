/**
 * Detects migrations that never fully applied.
 *
 * Migrations are applied by hand here, and a single failing statement aborts
 * the rest of the file silently — that is how `transfer_pending_to_available`
 * went missing while the tables around it existed. This parses every migration
 * for the objects it claims to create and checks them against the live
 * PostgREST schema, so a half-applied file shows up as missing columns/tables
 * rather than as a runtime surprise.
 *
 * Usage: node scripts/check-migrations.mjs
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(root, ".env.local") });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!URL || !KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or a Supabase key in .env.local");
  process.exit(1);
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

async function loadSchema() {
  const res = await fetch(`${URL}/rest/v1/`, { headers });
  if (!res.ok) throw new Error(`Schema fetch failed: ${res.status}`);
  const spec = await res.json();
  const tables = new Map();
  for (const [name, def] of Object.entries(spec.definitions ?? {})) {
    tables.set(name, new Set(Object.keys(def.properties ?? {})));
  }
  return tables;
}

/**
 * Functions PostgREST exposes as RPC endpoints. Trigger functions never appear
 * here by design, so this set is only meaningful for functions the app calls
 * with `.rpc()` — checking every CREATE FUNCTION against it reports every
 * trigger in the repo as missing.
 */
async function loadExposedFunctions() {
  const res = await fetch(`${URL}/rest/v1/`, { headers });
  const spec = await res.json();
  return new Set(
    Object.keys(spec.paths ?? {})
      .filter((p) => p.startsWith("/rpc/"))
      .map((p) => p.slice(5)),
  );
}

/** Function names the application actually invokes via supabase.rpc(...). */
function calledRpcNames() {
  const names = new Set();
  const re = /\.rpc\(\s*["'`]([a-z_][\w]*)["'`]/g;
  for (const appDir of ["src", "mobile", join("agency-site", "src")]) {
    for (const file of walk(join(root, appDir))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(re)) names.add(m[1]);
    }
  }
  return names;
}

const SKIP_DIRS = new Set([
  "node_modules", "ios", "android", ".expo", ".next", "build", "dist",
]);

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(path)) yield path;
  }
}

const strip = (sql) =>
  sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/--.*$/, ""))
    .join("\n");

function parse(sql) {
  const createdTables = new Set();
  const addedColumns = [];
  const createdFunctions = new Set();

  const tableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["']?([a-z_][\w]*)["']?/gi;
  for (const m of sql.matchAll(tableRe)) createdTables.add(m[1]);

  const colRe =
    /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?["']?([a-z_][\w]*)["']?\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?["']?([a-z_][\w]*)["']?/gi;
  for (const m of sql.matchAll(colRe)) addedColumns.push({ table: m[1], column: m[2] });

  const fnRe =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?["']?([a-z_][\w]*)["']?/gi;
  for (const m of sql.matchAll(fnRe)) createdFunctions.add(m[1]);

  return { createdTables, addedColumns, createdFunctions };
}

const schema = await loadSchema();
const exposedFns = await loadExposedFunctions();
const calledFns = calledRpcNames();
const dir = join(root, "supabase", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

const report = [];

for (const file of files) {
  const sql = strip(readFileSync(join(dir, file), "utf8"));
  const { createdTables, addedColumns, createdFunctions } = parse(sql);
  const missing = [];

  for (const table of createdTables) {
    if (!schema.has(table)) missing.push(`table ${table}`);
  }

  for (const { table, column } of addedColumns) {
    const cols = schema.get(table);
    if (!cols) {
      // Table itself is absent; already reported if this file created it.
      if (!createdTables.has(table)) missing.push(`table ${table} (for column ${column})`);
      continue;
    }
    if (!cols.has(column)) missing.push(`${table}.${column}`);
  }

  for (const fn of createdFunctions) {
    if (!calledFns.has(fn)) continue;
    if (!exposedFns.has(fn)) missing.push(`function ${fn}() — called by app code`);
  }

  if (missing.length) report.push({ file, missing });
}

if (!report.length) {
  console.log(`\nChecked ${files.length} migrations. Every declared object exists.\n`);
  process.exit(0);
}

console.log("");
for (const { file, missing } of report) {
  console.log(file);
  for (const m of missing) console.log(`    missing  ${m}`);
  console.log("");
}
const total = report.reduce((n, r) => n + r.missing.length, 0);
console.log(`${report.length} migration(s) with ${total} missing object(s).\n`);
process.exit(1);
