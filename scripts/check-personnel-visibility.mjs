/**
 * Verify the agency read projections against the real schema.
 *
 * PostgREST rejects an entire request for one unknown column, and the mobile
 * client used to discard that error, so a single wrong name silently emptied a
 * whole screen. Two such names hid here: `personnel.avatar_url` (portraits live
 * on `profiles`) and `agency_staff.hourly_rate` (rates live on `personnel`).
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const CASES = [
  ["fetchRoster", "agency_staff",
   "commission_rate, personnel:personnel_id(id, user_id, display_name, city, shield_score, is_available, hourly_rate)"],
  ["fetchStaffMember/person", "personnel",
   "id, user_id, display_name, city, shield_score, is_available, hourly_rate"],
  ["fetchStaffMember/staff", "agency_staff", "commission_rate, is_active"],
  ["searchPersonnel", "personnel",
   "id, user_id, display_name, city, shield_score, hourly_rate, is_available"],
  ["fetchNetworkGuards", "personnel",
   "id, user_id, display_name, city, phone, skills, shield_score, hourly_rate, is_available, intro_video_status"],
  ["fetchCoverCandidates", "agency_staff",
   "commission_rate, personnel:personnel_id(id, user_id, display_name, phone, city, shield_score, is_available, hourly_rate)"],
  ["fetchInvitations", "agency_invitations",
   "id, personnel_id, role, hourly_rate, status, created_at, personnel:personnel_id(display_name)"],
  ["avatarsByUserId", "profiles", "id, user_id, avatar_url"],
];

let failed = 0;
for (const [label, table, select] of CASES) {
  const { data, error } = await admin.from(table).select(select).limit(3);
  if (error) failed++;
  console.log(`${label.padEnd(24)} ${error ? `BROKEN — ${error.message}` : `ok (${data.length} rows)`}`);
}

console.log(failed === 0 ? "\nAll projections match the schema." : `\n${failed} broken.`);
process.exit(failed > 0 ? 1 : 0);
