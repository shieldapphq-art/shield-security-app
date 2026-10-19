/**
 * Promote the support account to admin and verify login.
 *
 * Usage:
 *   SUPPORT_ADMIN_EMAIL=you@example.com SUPPORT_ADMIN_PASSWORD='...' \
 *     node scripts/promote-support-admin.mjs
 *
 * Credentials come from env only — never hardcode or print passwords here.
 */

import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(__dirname, "..", ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const email = process.env.SUPPORT_ADMIN_EMAIL;
const password = process.env.SUPPORT_ADMIN_PASSWORD;
if (!email || !password) {
  console.error("Set SUPPORT_ADMIN_EMAIL and SUPPORT_ADMIN_PASSWORD env vars.");
  process.exit(1);
}

const admin = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const anon = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
const { data: signIn, error: signInErr } = await anon.auth.signInWithPassword({
  email,
  password,
});
if (signInErr || !signIn?.user) {
  console.error("LOGIN_FAIL", signInErr?.message || "no user");
  process.exit(1);
}

const { data: updated, error } = await admin
  .from("profiles")
  .update({ role: "admin" })
  .eq("id", signIn.user.id)
  .select("id, role, email");
console.log("PROFILE_UPDATE", error?.message || JSON.stringify(updated));
console.log("DONE — promoted", email);
