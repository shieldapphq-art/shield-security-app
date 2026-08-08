/**
 * Check every Supabase column reference against the live schema.
 *
 * PostgREST rejects an entire request when one column name is wrong, so a typo
 * empties a whole screen rather than blanking a single field — and several of
 * these hid for weeks behind clients that discarded the error object. The
 * agency roster and staff directory both rendered "nothing here" while the
 * table was full, and mobile agency signup silently created no agency row.
 *
 * Three surfaces are checked:
 *   1. select() projections   — run for real, so embedded relationships are
 *                               validated too, not just column names
 *   2. filters                — eq/neq/gt/in/order/... argument names
 *   3. insert/update/upsert   — payload keys, including objects declared as a
 *                               const above the call and merged with a spread
 *
 *   node scripts/check-queries.mjs [mobile|web] [--all]
 *
 * With no target it checks both apps. Exits non-zero if anything is broken.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// fileURLToPath, not .pathname — the repo path contains a space.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHOW_ALL = process.argv.includes("--all");

// The web app lives in src/, the Expo app in mobile/, and the Shield HQ agency
// site in agency-site/. Despite its README, agency-site points at the same
// Supabase project, so all three are checked against the same schema.
const TARGETS = { mobile: "mobile", web: "src", agencySite: "agency-site/src" };
const requested = process.argv.slice(2).filter((a) => a in TARGETS);
const roots = (requested.length ? requested : Object.keys(TARGETS)).map((name) => ({
  name,
  dir: join(ROOT, TARGETS[name]),
}));

const env = Object.fromEntries(
  readFileSync(join(ROOT, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(URL_BASE, KEY, { auth: { persistSession: false } });

// ── Authoritative schema, straight from PostgREST ───────────────────────────

/** table -> Set(column). Covers empty tables, which `select *` cannot. */
async function loadSchema() {
  const res = await fetch(`${URL_BASE}/rest/v1/`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  const spec = await res.json();
  const schema = new Map();
  for (const [table, def] of Object.entries(spec.definitions ?? {})) {
    schema.set(table, new Set(Object.keys(def.properties ?? {})));
  }
  return schema;
}

// ── Source scanning ─────────────────────────────────────────────────────────

const SKIP_DIRS = new Set([
  "node_modules", "ios", "android", ".expo", ".next", "build", "dist",
]);

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(path)) yield path;
  }
}

/** Read a quoted string whose opening quote sits at `i`. */
function readString(src, i) {
  const quote = src[i];
  if (!"\"'`".includes(quote)) return null;
  let out = "";
  for (let j = i + 1; j < src.length; j++) {
    const ch = src[j];
    if (ch === "\\") {
      out += src[j + 1];
      j++;
      continue;
    }
    if (ch === quote) return { value: out, end: j };
    // An interpolated template can't be checked statically.
    if (quote === "`" && ch === "$" && src[j + 1] === "{") return null;
    out += ch;
  }
  return null;
}

/** Read a balanced {...} or [...] beginning at `i`, skipping strings. */
function readBalanced(src, i) {
  const open = src[i];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const ch = src[j];
    if ("\"'`".includes(ch)) {
      const s = readString(src, j);
      if (!s) return null;
      j = s.end;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return { text: src.slice(i, j + 1), end: j };
    }
  }
  return null;
}

/**
 * Find `const <name> = {` nearest *above* `beforeIndex`.
 *
 * Files with one branch per role declare `const base = {...}` several times;
 * taking the first match in the file attributes the venue payload to agencies.
 */
function findDeclaration(src, name, beforeIndex) {
  const re = new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*(?::[^=]+)?=\\s*\\{`, "g");
  let best = -1;
  let m;
  while ((m = re.exec(src))) {
    if (m.index >= beforeIndex) break;
    best = m.index + m[0].length - 1;
  }
  return best;
}

/**
 * Top-level keys of an object literal, following `...spread` references to
 * consts declared in the same file. Signup builds its payload that way.
 */
function objectKeys(objText, src, beforeIndex, seen = new Set()) {
  const body = objText.slice(1, -1);
  const keys = [];
  let depth = 0;
  let token = "";
  const parts = [];
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if ("\"'`".includes(ch)) {
      const s = readString(body, i);
      if (s) {
        token += body.slice(i, s.end + 1);
        i = s.end;
        continue;
      }
    }
    if ("{[(".includes(ch)) depth++;
    if ("}])".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(token);
      token = "";
      continue;
    }
    token += ch;
  }
  parts.push(token);

  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;

    const spread = part.match(/^\.\.\.\s*([A-Za-z_$][\w$]*)$/);
    if (spread) {
      const name = spread[1];
      if (seen.has(name)) continue;
      seen.add(name);
      const braceAt = findDeclaration(src, name, beforeIndex);
      if (braceAt !== -1) {
        const obj = readBalanced(src, braceAt);
        if (obj) keys.push(...objectKeys(obj.text, src, braceAt, seen));
      }
      continue;
    }
    if (part.startsWith("...")) continue; // spread of a call or literal

    const named = part.match(/^["']?([A-Za-z_][\w]*)["']?\s*:/);
    if (named) {
      keys.push(named[1]);
      continue;
    }
    // Shorthand `{ status }`
    const shorthand = part.match(/^([A-Za-z_][\w]*)$/);
    if (shorthand) keys.push(shorthand[1]);
  }
  return keys;
}

const FILTERS =
  /\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains|containedBy|overlaps|order|not|filter)\(\s*(["'`])([^"'`]*)\2/g;

const selects = [];
const columnRefs = []; // { table, column, kind, rel, line }
const dynamic = [];

for (const file of roots.flatMap(({ dir }) => [...walk(dir)])) {
  const src = readFileSync(file, "utf8");
  const rel = relative(ROOT, file);

  // Queries built up over several statements (`let q = supabase.from("bookings")`
  // then `q = q.eq(...)` inside a branch) would otherwise have their filters
  // blamed on whichever `.from()` happens to sit closest above them.
  // Declarations are positional, not a name->table map: two functions in one
  // file both saying `let query = supabase.from(...)` refer to different
  // tables, so each use resolves to the nearest declaration above it.
  const builderDecls = [];
  const builderNames = new Set();
  const builderRe =
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*supabase\s*\.\s*from\(\s*["'`]([A-Za-z_][\w]*)["'`]\s*\)/g;
  let b;
  while ((b = builderRe.exec(src))) {
    builderDecls.push({ name: b[1], table: b[2], index: b.index });
    builderNames.add(b[1]);
  }

  const tableForBuilder = (name, useIndex) => {
    let table = null;
    for (const d of builderDecls) {
      if (d.name !== name || d.index >= useIndex) continue;
      table = d.table;
    }
    return table;
  };

  for (const name of builderNames) {
    const re = new RegExp(
      `\\b${name}\\s*\\.\\s*(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains|containedBy|overlaps|order|not|filter)\\(\\s*(["'\`])([^"'\`]*)\\2`,
      "g",
    );
    let v;
    while ((v = re.exec(src))) {
      const table = tableForBuilder(name, v.index);
      if (!table) continue;
      let column = v[3];
      if (!column || column.includes("(") || column.includes(".")) continue;
      if (column.includes("->")) column = column.split("->")[0].trim();
      const line = src.slice(0, v.index).split("\n").length;
      columnRefs.push({ rel, line, table, column, kind: `.${v[1]}()` });
    }
  }

  const fromRe = /\.from\(\s*["'`]([A-Za-z_][\w]*)["'`]\s*\)/g;
  let m;
  while ((m = fromRe.exec(src))) {
    const table = m[1];
    const start = m.index + m[0].length;
    const line = src.slice(0, m.index).split("\n").length;

    // The chain ends at the next .from() or ~1200 chars, whichever comes first.
    let slice = src.slice(start, start + 1200);
    const nextFrom = slice.indexOf(".from(");
    if (nextFrom !== -1) slice = slice.slice(0, nextFrom);

    // 1. select projection — checked live so relationships are covered
    const selIdx = slice.indexOf(".select(");
    if (selIdx !== -1 && !/;|\bawait\b/.test(slice.slice(0, selIdx))) {
      let k = start + selIdx + ".select(".length;
      while (/\s/.test(src[k])) k++;
      const str = readString(src, k);
      if (str) selects.push({ rel, line, table, projection: str.value.replace(/\s+/g, " ").trim() });
      else dynamic.push({ rel, line, table, kind: "select" });
    }

    // 2. filter arguments
    FILTERS.lastIndex = 0;
    let f;
    while ((f = FILTERS.exec(slice))) {
      // Already attributed above, to the table the variable was built from.
      const before = slice.slice(0, f.index).match(/([A-Za-z_$][\w$]*)\s*$/);
      if (before && builderNames.has(before[1])) continue;

      let column = f[3];
      if (!column || column.includes("(") || column.includes(".")) continue;
      // `metadata->>type` addresses a key inside JSON; only the column before
      // the arrow is a real column, and the rest is not ours to validate.
      if (column.includes("->")) column = column.split("->")[0].trim();
      columnRefs.push({ rel, line, table, column, kind: `.${f[1]}()` });
    }

    // 3. insert / update / upsert payload keys
    const writeRe = /\.(insert|update|upsert)\(\s*/g;
    let w;
    while ((w = writeRe.exec(slice))) {
      let k = start + w.index + w[0].length;
      let ch = src[k];
      if (ch === "[") {
        const arr = readBalanced(src, k);
        if (!arr) continue;
        k = src.indexOf("{", k);
        ch = src[k];
      }
      if (ch !== "{") {
        const ident = src.slice(k).match(/^([A-Za-z_$][\w$]*)/);
        if (!ident) {
          dynamic.push({ rel, line, table, kind: `.${w[1]}()` });
          continue;
        }
        const braceAt = findDeclaration(src, ident[1], k);
        if (braceAt === -1) {
          dynamic.push({ rel, line, table, kind: `.${w[1]}()` });
          continue;
        }
        const obj = readBalanced(src, braceAt);
        if (obj) {
          for (const column of objectKeys(obj.text, src, braceAt)) {
            columnRefs.push({ rel, line, table, column, kind: `.${w[1]}()` });
          }
        }
        continue;
      }
      const obj = readBalanced(src, k);
      if (!obj) continue;
      for (const column of objectKeys(obj.text, src, k)) {
        columnRefs.push({ rel, line, table, column, kind: `.${w[1]}()` });
      }
    }
  }
}

// ── Report ──────────────────────────────────────────────────────────────────

const schema = await loadSchema();
const problems = [];

// Column references, checked against the schema locally.
const seenRef = new Set();
for (const ref of columnRefs) {
  const cols = schema.get(ref.table);
  if (!cols) {
    const key = `table:${ref.table}`;
    if (!seenRef.has(key)) {
      seenRef.add(key);
      problems.push({ ...ref, message: `table '${ref.table}' does not exist` });
    }
    continue;
  }
  if (cols.has(ref.column)) continue;
  const key = `${ref.table}.${ref.column}@${ref.rel}:${ref.line}`;
  if (seenRef.has(key)) continue;
  seenRef.add(key);
  problems.push({ ...ref, message: `${ref.table}.${ref.column} does not exist` });
}

// Select projections, run for real.
const byKey = new Map();
for (const q of selects) {
  const key = `${q.table}::${q.projection}`;
  if (!byKey.has(key)) byKey.set(key, { ...q, sites: [] });
  byKey.get(key).sites.push(`${q.rel}:${q.line}`);
}

for (const q of byKey.values()) {
  // Not head:true — PostgREST puts the reason in the body.
  const { error } = await admin.from(q.table).select(q.projection).limit(1);
  if (error) {
    problems.push({ ...q, kind: ".select()", message: error.message, sites: q.sites });
  }
}

const byFile = new Map();
for (const p of problems) {
  const list = byFile.get(p.rel) ?? [];
  list.push(p);
  byFile.set(p.rel, list);
}

for (const [file, list] of [...byFile.entries()].sort()) {
  console.log(`\n${file}`);
  for (const p of list) {
    console.log(`  ${String(p.line).padStart(4)}  ${p.kind.padEnd(12)} ${p.message}`);
  }
}

if (SHOW_ALL && dynamic.length) {
  console.log("\n── dynamic, check by hand ──");
  for (const d of dynamic) console.log(`  ${d.rel}:${d.line} ${d.kind} on ${d.table}`);
}

console.log(
  `\nChecked ${byKey.size} selects and ${columnRefs.length} column references ` +
    `across ${schema.size} tables.`,
);
console.log(problems.length === 0 ? "Everything matches the schema." : `${problems.length} problems.`);
process.exit(problems.length > 0 ? 1 : 0);
