/**
 * Reset the support admin account's password and ensure its admin profile.
 *
 * Usage:
 *   SUPPORT_ADMIN_EMAIL=you@example.com SUPPORT_ADMIN_PASSWORD='new-password' \
 *     node scripts/reset-support-admin.mjs
 *
 * Credentials come from env only — never hardcode or print passwords here.
 */

import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, "..", ".env.local");
const env = Object.fromEntries(
  fs
    .readFileSync(envPath, "utf8")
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

// generateLink returns the user without needing listUsers (which 500s on this project)
const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
  type: "recovery",
  email,
});
if (linkErr) {
  console.error("GENERATE_LINK_FAIL", linkErr.message);
  process.exit(1);
}

const userId = linkData.user.id;
console.log("USER_ID", userId);

const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
  password,
  email_confirm: true,
});
if (updErr) {
  console.error("UPDATE_FAIL", updErr.message);
  process.exit(1);
}
console.log("PASSWORD_SET");

const { data: profiles } = await admin
  .from("profiles")
  .select("id, role, email, user_id")
  .or(`id.eq.${userId},email.eq.${email}`);
console.log("PROFILES", JSON.stringify(profiles));

if (!profiles?.length) {
  const { error } = await admin.from("profiles").insert({
    id: userId,
    role: "admin",
    email,
    display_name: "Shield Support",
    is_verified: true,
    is_active: true,
  });
  console.log("PROFILE_INSERT", error ? error.message : "ok");
}

const anon = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
const { data: signIn, error: signInErr } = await anon.auth.signInWithPassword({
  email,
  password,
});
if (signInErr) {
  console.error("LOGIN_FAIL", signInErr.message);
  process.exit(1);
}
console.log("LOGIN_OK", signIn.user.id);
console.log("DONE — password reset for", email);
