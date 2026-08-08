/**
 * Seed the shift marketplace with realistic posts.
 *
 * shift_posts is empty, so the marketplace and accept-shift screens render a
 * blank list no matter how correct the code is. This gives a tester something
 * to browse, filter, and apply to.
 *
 *   node scripts/seed-marketplace.mjs          seed (replaces previous seed)
 *   node scripts/seed-marketplace.mjs --clear  remove seeded rows only
 *
 * Rows are matched by title on re-run, so it never stacks duplicates and never
 * touches posts created through the app.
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

/** `days` from today as YYYY-MM-DD. */
function inDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const POSTS = [
  {
    title: "Door Supervisor — Saturday Night",
    shift_type: "door_supervisor",
    location_name: "The Craufurd Arms",
    location_address: "Stratford Road, Wolverton, Milton Keynes MK12 5LT",
    location_lat: 52.0632, location_lng: -0.8034,
    in_days: 3, start_time: "21:00", end_time: "03:00",
    hourly_rate: 16.5, positions_available: 2, urgency: "normal",
    sia_required: true, dress_code: "Black shirt, black trousers, black shoes",
    requirements: ["SIA Door Supervisor licence", "2+ years venue experience"],
    description:
      "Busy live music venue. Two supervisors on the front door managing entry, ID checks and capacity. Regular weekend work available for the right person.",
  },
  {
    title: "Event Security — Stadium Concert",
    shift_type: "event_security",
    location_name: "Stadium MK",
    location_address: "Stadium Way West, Bletchley, Milton Keynes MK1 1ST",
    location_lat: 52.0094, location_lng: -0.7335,
    in_days: 9, start_time: "15:00", end_time: "23:30",
    hourly_rate: 14.5, positions_available: 12, urgency: "normal",
    sia_required: true, dress_code: "Hi-vis provided on arrival",
    requirements: ["SIA licence", "Crowd safety awareness"],
    description:
      "Large capacity concert. Roles across pit, concourse and exit management. Full briefing at 15:00, hot food provided.",
  },
  {
    title: "URGENT — Static Guard, Overnight Cover",
    shift_type: "static_guard",
    location_name: "Brinklow Construction Site",
    location_address: "Brinklow, Milton Keynes MK10 0DE",
    location_lat: 52.0331, location_lng: -0.6899,
    in_days: 1, start_time: "19:00", end_time: "07:00",
    hourly_rate: 15.0, positions_available: 1, urgency: "urgent",
    sia_required: true, dress_code: "Own boots and hi-vis required",
    requirements: ["SIA Security Guard licence", "Own transport"],
    description:
      "Overnight cover on a live construction site following a last-minute cancellation. Site cabin with heating and kettle. Hourly patrol log required.",
  },
  {
    title: "Retail Security — Weekday Cover",
    shift_type: "retail_security",
    location_name: "Centre:MK",
    location_address: "Midsummer Boulevard, Milton Keynes MK9 3ES",
    location_lat: 52.0417, location_lng: -0.7573,
    in_days: 5, start_time: "09:00", end_time: "18:00",
    hourly_rate: 13.5, positions_available: 2, urgency: "normal",
    sia_required: true, dress_code: "Smart black suit, no logos",
    requirements: ["SIA licence", "Retail loss prevention experience"],
    description:
      "Store detective and floor presence across two units. Body-worn camera issued on shift. Experience with detention procedure preferred.",
  },
  {
    title: "CCTV Operator — Control Room",
    shift_type: "cctv_operator",
    location_name: "Central Control Room",
    location_address: "Silbury Boulevard, Milton Keynes MK9 2AH",
    location_lat: 52.0435, location_lng: -0.7595,
    in_days: 6, start_time: "22:00", end_time: "06:00",
    hourly_rate: 17.0, positions_available: 1, urgency: "normal",
    sia_required: true, dress_code: "Smart casual",
    requirements: ["SIA CCTV Public Space Surveillance licence", "Incident logging experience"],
    description:
      "Night shift in a multi-site control room. Monitoring 40+ cameras, radio dispatch to mobile units, and written incident reports.",
  },
  {
    title: "Corporate Reception Security",
    shift_type: "corporate_security",
    location_name: "Witan Gate House",
    location_address: "500-600 Witan Gate, Milton Keynes MK9 1SH",
    location_lat: 52.0396, location_lng: -0.7621,
    in_days: 7, start_time: "07:00", end_time: "19:00",
    hourly_rate: 15.5, positions_available: 1, urgency: "normal",
    sia_required: true, dress_code: "Full business suit and tie",
    requirements: ["SIA licence", "Front of house experience", "Confident communicator"],
    description:
      "Corporate front of house covering visitor management, access control and post. Client-facing role — presentation matters.",
  },
  {
    title: "EMERGENCY — Door Team, Two Needed Tonight",
    shift_type: "door_supervisor",
    location_name: "Pop World Birmingham",
    location_address: "Broad Street, Birmingham B1 2HF",
    location_lat: 52.4776, location_lng: -1.9099,
    in_days: 0, start_time: "20:00", end_time: "04:00",
    hourly_rate: 22.0, positions_available: 2, urgency: "emergency",
    sia_required: true, dress_code: "Black door kit",
    requirements: ["SIA Door Supervisor licence", "Broad Street experience preferred"],
    description:
      "Two of our team have called in sick. Premium rate for same-day cover. Busy Broad Street venue, experienced supervisors only.",
  },
  {
    title: "Close Protection — Private Client",
    shift_type: "close_protection",
    location_name: "Confidential — Central London",
    location_address: "Mayfair, London W1K",
    location_lat: 51.5099, location_lng: -0.1476,
    in_days: 12, start_time: "08:00", end_time: "20:00",
    hourly_rate: 32.0, positions_available: 2, urgency: "normal",
    sia_required: true, dress_code: "Business dress, discreet",
    requirements: ["SIA Close Protection licence", "First aid certified", "Clean UK driving licence"],
    description:
      "Two-person detail for a visiting private client. Residence and travel. Full brief issued 48 hours in advance under NDA.",
  },
  {
    title: "Mobile Patrol — Multi-Site Round",
    shift_type: "mobile_patrol",
    location_name: "Northampton Industrial Estate",
    location_address: "Brackmills, Northampton NN4 7BW",
    location_lat: 52.2246, location_lng: -0.8564,
    in_days: 4, start_time: "18:00", end_time: "06:00",
    hourly_rate: 14.0, positions_available: 1, urgency: "normal",
    sia_required: true, dress_code: "Uniform and boots provided",
    requirements: ["SIA licence", "Full clean driving licence", "Lock-up experience"],
    description:
      "Eight-site patrol round with alarm response. Company vehicle and fuel card provided. Checkpoint scans logged through the app.",
  },
  {
    title: "Festival Security — Weekend Camping",
    shift_type: "event_security",
    location_name: "Campbell Park",
    location_address: "Avebury Boulevard, Milton Keynes MK9 4AD",
    location_lat: 52.0378, location_lng: -0.7472,
    in_days: 14, start_time: "12:00", end_time: "00:00",
    hourly_rate: 15.0, positions_available: 20, urgency: "normal",
    sia_required: true, dress_code: "Hi-vis provided, wear layers",
    requirements: ["SIA licence", "Comfortable working outdoors"],
    description:
      "Weekend festival across campsite, arena and gates. Accommodation available on site. Both days preferred but single days considered.",
  },
  {
    title: "Concierge — Residential Block",
    shift_type: "concierge",
    location_name: "The Hub Residences",
    location_address: "Avebury Boulevard, Milton Keynes MK9 2JH",
    location_lat: 52.0389, location_lng: -0.7541,
    in_days: 8, start_time: "14:00", end_time: "22:00",
    hourly_rate: 13.0, positions_available: 1, urgency: "normal",
    sia_required: false, dress_code: "Provided uniform",
    requirements: ["Customer service experience", "Basic IT literacy"],
    description:
      "Residential concierge covering parcels, visitor access and contractor sign-in. Non-SIA role, friendly building.",
  },
  {
    title: "Door Supervisor — Sunday Sports Bar",
    shift_type: "door_supervisor",
    location_name: "The Grafton",
    location_address: "Grafton Gate, Milton Keynes MK9 1AT",
    location_lat: 52.0402, location_lng: -0.7673,
    in_days: 10, start_time: "16:00", end_time: "23:00",
    hourly_rate: 15.0, positions_available: 1, urgency: "normal",
    sia_required: true, dress_code: "Black polo provided",
    requirements: ["SIA Door Supervisor licence"],
    description:
      "Sunday fixture day in a large sports bar. Steady crowd, mostly ID checks and monitoring the beer garden.",
  },
];

const TITLES = POSTS.map((p) => p.title);

const { error: delErr, count: removed } = await db
  .from("shift_posts")
  .delete({ count: "exact" })
  .in("title", TITLES);
if (delErr) {
  console.error("Could not clear previous seed:", delErr.message);
  process.exit(1);
}
console.log(`removed ${removed ?? 0} previously seeded post(s)`);

if (process.argv.includes("--clear")) {
  console.log("cleared. nothing seeded.");
  process.exit(0);
}

// Posts need a venue to hang off so the marketplace can show who is hiring.
const { data: venues, error: venueErr } = await db
  .from("venues")
  .select("id, user_id, name")
  .order("created_at", { ascending: true });
if (venueErr || !venues?.length) {
  console.error("No venues to attach posts to:", venueErr?.message ?? "none found");
  process.exit(1);
}

const rows = POSTS.map((p, i) => {
  const venue = venues[i % venues.length];
  const { in_days, ...rest } = p;
  return {
    ...rest,
    venue_id: venue.id,
    posted_by: venue.user_id,
    shift_date: inDays(in_days),
    positions_filled: 0,
    status: "open",
    application_deadline: new Date(Date.now() + in_days * 864e5).toISOString(),
  };
});

const { data: inserted, error } = await db.from("shift_posts").insert(rows).select("id, title, urgency");
if (error) {
  console.error("Seed failed:", error.message);
  process.exit(1);
}

console.log(`\nseeded ${inserted.length} shift posts:`);
for (const r of inserted) {
  const flag = r.urgency === "normal" ? "" : `  [${r.urgency.toUpperCase()}]`;
  console.log(`  ${r.title}${flag}`);
}
console.log("\nrun with --clear to remove them again");
