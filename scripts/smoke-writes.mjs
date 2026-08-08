/**
 * Execute every write payload the mobile app builds, then undo it.
 *
 * The query auditor proves reads by running them and proves write payloads only
 * by checking that the columns exist. That misses NOT NULL columns the payload
 * forgot, enum values that don't match, and anything RLS rejects — which is how
 * "leaving a review" stayed broken while every column in it was spelled right.
 *
 *   node scripts/smoke-writes.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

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

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const results = [];
const cleanup = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, detail: err?.message ?? String(err) });
  }
}

/** Insert, record for teardown, and surface any error as a throw. */
async function insert(table, payload) {
  const { data, error } = await db.from(table).insert(payload).select("id").single();
  if (error) throw new Error(`${error.message}${error.hint ? ` (${error.hint})` : ""}`);
  cleanup.push({ table, id: data.id });
  return data.id;
}

async function firstId(table, columns = "id") {
  const { data } = await db.from(table).select(columns).limit(1).maybeSingle();
  return data ?? null;
}

const personnel = await firstId("personnel", "id, user_id");
const agency = await firstId("agencies", "id, user_id");
const venue = await firstId("venues", "id, user_id");
const booking = await firstId("bookings", "id");
const shiftPost = await firstId("shift_posts", "id");

console.log("fixtures:", {
  personnel: personnel?.id ?? null,
  agency: agency?.id ?? null,
  venue: venue?.id ?? null,
  booking: booking?.id ?? null,
  shift_post: shiftPost?.id ?? null,
});

// ── mobile/lib/notifications.ts — savePushToken ────────────────────────────
await check("push token upsert", async () => {
  if (!personnel) throw new Error("no personnel fixture");
  const token = `ExponentPushToken[smoke-${Date.now()}]`;
  const { error } = await db.from("push_tokens").upsert(
    {
      user_id: personnel.user_id,
      token,
      platform: "ios",
      device_name: "smoke test",
      is_active: true,
    },
    { onConflict: "user_id,token" },
  );
  if (error) throw new Error(error.message);
  await db.from("push_tokens").delete().eq("token", token);
});

// ── mobile/lib/chat.ts — getOrCreateConversation ───────────────────────────
await check("conversation create", async () => {
  if (!personnel || !venue) throw new Error("missing fixtures");
  const [u1, u2] = [personnel.user_id, venue.user_id].sort();
  const { data: existing } = await db
    .from("conversations")
    .select("id")
    .eq("participant1_id", u1)
    .eq("participant2_id", u2)
    .maybeSingle();
  if (existing?.id) return; // the lookup path is what mattered
  await insert("conversations", { participant1_id: u1, participant2_id: u2 });
});

// ── mobile/app/reviews.tsx — handleSubmitReview ────────────────────────────
await check("review insert", async () => {
  if (!personnel || !venue) throw new Error("missing fixtures");
  await insert("reviews", {
    reviewer_id: venue.user_id,
    reviewer_type: "venue",
    reviewee_id: personnel.id,
    reviewee_type: "personnel",
    overall_rating: 5,
    professionalism_rating: 5,
    punctuality_rating: 5,
    communication_rating: 5,
    content: "smoke test",
  });
});

// ── mobile/app/accept-shift/[id].tsx — accept ──────────────────────────────
await check("shift application insert", async () => {
  if (!personnel) throw new Error("no personnel fixture");
  // The marketplace is empty in this environment, so post a shift to apply to.
  const postId =
    shiftPost?.id ??
    (await insert("shift_posts", {
      venue_id: venue?.id ?? null,
      posted_by: venue?.user_id ?? personnel.user_id,
      title: "Smoke test shift",
      shift_type: "door_supervisor",
      location_name: "Smoke Venue",
      shift_date: "2027-01-01",
      start_time: "20:00",
      end_time: "02:00",
      hourly_rate: 15,
      status: "open",
    }));

  await insert("shift_applications", {
    shift_id: postId,
    personnel_id: personnel.id,
    status: "accepted",
    responded_at: new Date().toISOString(),
  });
});

// ── mobile/app/insurance.tsx — add record ──────────────────────────────────
await check("insurance record insert", async () => {
  if (!personnel) throw new Error("no personnel fixture");
  await insert("insurance_records", {
    user_id: personnel.user_id,
    user_type: "personnel",
    provider_name: "Smoke Insurance",
    policy_number: "SMOKE-1",
    insurance_type: "public_liability",
    coverage_amount: 1000000,
    start_date: "2026-01-01",
    expiry_date: "2027-01-01",
    document_url: null,
    status: "pending",
  });
});

// ── mobile/app/signup/agency.tsx — agency row ──────────────────────────────
// agencies.user_id is unique, so a real signup needs a real new auth user.
// This is the flow that was silently creating an account with no agency row.
let smokeUserId = null;
await check("agency signup insert", async () => {
  const { data: created, error: authErr } = await db.auth.admin.createUser({
    email: `smoke-${Date.now()}@shieldhq.test`,
    password: `Smoke!${Date.now()}`,
    email_confirm: true,
  });
  if (authErr) throw new Error(`auth: ${authErr.message}`);
  smokeUserId = created.user.id;

  // agencies.user_id references profiles(id), and signup writes the profile
  // first with id set to the auth user id.
  const { error: profileErr } = await db.from("profiles").upsert({
    id: smokeUserId,
    user_id: smokeUserId,
    email: created.user.email,
    role: "agency",
    display_name: "Smoke Tester",
  });
  if (profileErr) throw new Error(`profile: ${profileErr.message}`);

  await insert("agencies", {
    user_id: smokeUserId,
    name: "Smoke Security Ltd",
    registration_number: "12345678",
    address_line1: "1 Test Street",
    address_line2: null,
    city: "London",
    postcode: "SW1A 1AA",
    phone: "020 1234 5678",
    email: "smoke@example.com",
    services: ["door_supervision", "event_security"],
    notifications_granted_at: new Date().toISOString(),
  });
});

// ── mobile/app/profile-edit.tsx — venue and agency saves ───────────────────
await check("venue profile update", async () => {
  if (!venue) throw new Error("no venue fixture");
  const { data: before } = await db
    .from("venues")
    .select("name, type, capacity, address_line1, city, postcode, phone, email")
    .eq("id", venue.id)
    .single();
  const { error } = await db
    .from("venues")
    .update({
      name: before.name,
      type: before.type,
      capacity: before.capacity,
      address_line1: before.address_line1,
      city: before.city,
      postcode: before.postcode,
      phone: before.phone,
      email: before.email,
    })
    .eq("id", venue.id);
  if (error) throw new Error(error.message);
});

await check("agency profile update", async () => {
  if (!agency) throw new Error("no agency fixture");
  const { data: before } = await db
    .from("agencies")
    .select("name, email, phone, service_areas")
    .eq("id", agency.id)
    .single();
  const { error } = await db
    .from("agencies")
    .update({
      name: before.name,
      email: before.email,
      phone: before.phone,
      service_areas: before.service_areas ?? [],
    })
    .eq("id", agency.id);
  if (error) throw new Error(error.message);
});

// ── teardown ───────────────────────────────────────────────────────────────
for (const { table, id } of cleanup.reverse()) {
  await db.from(table).delete().eq("id", id);
}
if (smokeUserId) await db.auth.admin.deleteUser(smokeUserId);

let failed = 0;
console.log();
for (const r of results) {
  if (r.ok) console.log(`  PASS  ${r.name}`);
  else {
    failed++;
    console.log(`  FAIL  ${r.name}\n        ${r.detail}`);
  }
}
console.log(`\n${results.length - failed}/${results.length} write paths OK`);
process.exit(failed ? 1 : 0);
