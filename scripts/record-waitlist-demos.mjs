#!/usr/bin/env node
/**
 * Record enterprise-looking waitlist product demos via Playwright + ffmpeg.
 *
 * Captions + title card are burned in-browser (this Homebrew ffmpeg lacks drawtext).
 *
 * Usage (Next.js must be running on :3000):
 *   node scripts/record-waitlist-demos.mjs
 *
 * Outputs:
 *   docs/waitlist-demos/{guard,venue,agency,business}-demo.mp4
 */

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import {
  mkdirSync,
  existsSync,
  readdirSync,
  writeFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const OUT_DIR = join(ROOT, "docs", "waitlist-demos");
const RAW_DIR = join(OUT_DIR, ".raw");
const FFMPEG = "/opt/homebrew/bin/ffmpeg";
const FFPROBE = "/opt/homebrew/bin/ffprobe";
const BASE = process.env.DEMO_BASE_URL || "http://localhost:3000";
const W = 1280;
const H = 720;

const DEMOS = [
  {
    id: "guard",
    role: "personnel",
    title: "Shield HQ",
    slogan: "Security shifts, simplified",
    outName: "guard-demo.mp4",
    beats: [
      { path: "/d/personnel", caption: "Find shifts near you", dwellMs: 11000, scroll: 0.35 },
      { path: "/d/personnel/jobs", caption: "Claim in one tap", dwellMs: 12000, scroll: 0.45 },
      {
        path: "/d/personnel/mission-control",
        caption: "Check in on the night",
        dwellMs: 12000,
        scroll: 0.25,
      },
      { path: "/d/personnel/earnings", caption: "Get paid", dwellMs: 11000, scroll: 0.2 },
    ],
  },
  {
    id: "venue",
    role: "venue",
    title: "Shield HQ",
    slogan: "Venue security, under control",
    outName: "venue-demo.mp4",
    beats: [
      { path: "/d/venue", caption: "Book cover for tonight", dwellMs: 11000, scroll: 0.3 },
      { path: "/d/venue/bookings", caption: "Manage every booking", dwellMs: 11000, scroll: 0.35 },
      { path: "/d/venue/live", caption: "See who's on site", dwellMs: 12000, scroll: 0.25 },
      {
        path: "/d/venue/mission-control",
        caption: "Stay on top of late arrivals",
        dwellMs: 12000,
        scroll: 0.2,
      },
    ],
  },
  {
    id: "agency",
    role: "agency",
    title: "Shield HQ",
    slogan: "Agency ops, live and clear",
    outName: "agency-demo.mp4",
    beats: [
      {
        path: "/d/agency/mission-control",
        caption: "Live Mission Control",
        dwellMs: 12000,
        scroll: 0.2,
      },
      { path: "/d/agency/tracking", caption: "Track every officer", dwellMs: 12000, scroll: 0.3 },
      { path: "/d/agency/bookings", caption: "Cover gaps fast", dwellMs: 11000, scroll: 0.35 },
      { path: "/d/agency/quotes", caption: "Quotes & invoices", dwellMs: 11000, scroll: 0.3 },
    ],
  },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} ${args.join(" ")}\nexit ${code}\n${stderr.slice(-2500)}`));
    });
  });
}

const TITLE_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin:0; width:100%; height:100%; background:#080a0f; overflow:hidden; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
  .wrap { width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; position:relative; }
  .glow { position:absolute; width:520px; height:520px; border-radius:50%; background:rgba(0,212,170,0.10); filter:blur(90px); }
  h1 { position:relative; margin:0; color:#fff; font-size:78px; font-weight:700; letter-spacing:-0.03em; opacity:0; animation: in 0.7s ease forwards; }
  p { position:relative; margin:18px 0 0; color:#c8c8c8; font-size:30px; font-weight:400; opacity:0; animation: in 0.7s ease 0.25s forwards; }
  @keyframes in { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
</style>
</head>
<body>
  <div class="wrap">
    <div class="glow"></div>
    <h1 id="t"></h1>
    <p id="s"></p>
  </div>
  <script>
    const q = new URLSearchParams(location.search);
    document.getElementById('t').textContent = q.get('title') || 'Shield HQ';
    document.getElementById('s').textContent = q.get('slogan') || '';
  </script>
</body>
</html>`;

async function ensureCaptionOverlay(page, text) {
  await page.evaluate((caption) => {
    let el = document.getElementById("__shield_demo_caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "__shield_demo_caption";
      el.setAttribute(
        "style",
        [
          "position:fixed",
          "left:50%",
          "bottom:48px",
          "transform:translateX(-50%)",
          "z-index:2147483647",
          "pointer-events:none",
          "max-width:90%",
          "padding:14px 28px",
          "border-radius:12px",
          "background:rgba(8,10,15,0.72)",
          "color:#ffffff",
          "font:700 34px/1.25 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
          "letter-spacing:-0.01em",
          "text-align:center",
          "text-shadow:0 2px 10px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.9)",
          "box-shadow:0 8px 32px rgba(0,0,0,0.35)",
          "opacity:0",
          "transition:opacity 0.35s ease",
        ].join(";"),
      );
      document.documentElement.appendChild(el);
    }
    el.textContent = caption;
    requestAnimationFrame(() => {
      el.style.opacity = "1";
    });
  }, text);
}

async function clearCaption(page) {
  await page.evaluate(() => {
    const el = document.getElementById("__shield_demo_caption");
    if (el) el.style.opacity = "0";
  }).catch(() => {});
}

async function smoothScroll(page, fraction) {
  await page.evaluate(async (frac) => {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const target = Math.min(max, max * frac);
    const steps = 28;
    for (let i = 1; i <= steps; i++) {
      window.scrollTo({ top: (target * i) / steps, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 55));
    }
  }, fraction);
}

async function settle(page) {
  try {
    await page.waitForLoadState("networkidle", { timeout: 8000 });
  } catch {
    /* empty shells / long-poll OK */
  }
  await sleep(700);
}

async function recordDemo(demo) {
  const videoDir = join(RAW_DIR, demo.id);
  mkdirSync(videoDir, { recursive: true });
  for (const f of readdirSync(videoDir)) {
    if (f.endsWith(".webm")) rmSync(join(videoDir, f), { force: true });
  }

  const titlePath = join(videoDir, "title.html");
  writeFileSync(titlePath, TITLE_HTML);

  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage"],
  });

  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
    recordVideo: { dir: videoDir, size: { width: W, height: H } },
  });

  await context.addCookies([
    { name: "shield_guest_role", value: demo.role, url: BASE },
  ]);

  const page = await context.newPage();
  await page.addInitScript((role) => {
    try {
      localStorage.setItem("shield_guest_role", role);
      document.cookie = `shield_guest_role=${role}; path=/; max-age=${60 * 60 * 24 * 30}`;
    } catch {
      /* ignore */
    }
  }, demo.role);

  async function assertGuest() {
    await context.addCookies([
      { name: "shield_guest_role", value: demo.role, url: BASE },
    ]);
    await page.evaluate((role) => {
      localStorage.setItem("shield_guest_role", role);
      document.cookie = `shield_guest_role=${role}; path=/; max-age=${60 * 60 * 24 * 30}`;
    }, demo.role).catch(() => {});
  }

  const blockers = [];

  // Title card (~3.2s)
  const titleUrl =
    pathToFileURL(titlePath).href +
    `?title=${encodeURIComponent(demo.title)}&slogan=${encodeURIComponent(demo.slogan)}`;
  await page.goto(titleUrl, { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // Soft black between title and product
  await page.goto("about:blank");
  await page.evaluate(() => {
    document.documentElement.style.background = "#080a0f";
    document.body.style.background = "#080a0f";
  });
  await sleep(350);

  for (const beat of demo.beats) {
    const url = `${BASE}${beat.path}`;
    try {
      await assertGuest();
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await settle(page);

      const finalUrl = page.url();
      if (finalUrl.includes("/login") || finalUrl.includes("/signup")) {
        blockers.push(`${demo.id}: ${beat.path} redirected to ${finalUrl}`);
        await assertGuest();
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
        await settle(page);
        if (page.url().includes("/login") || page.url().includes("/signup")) {
          blockers.push(`${demo.id}: still blocked on ${beat.path}`);
        }
      }

      await ensureCaptionOverlay(page, beat.caption);
      await sleep(Math.max(1800, Math.floor(beat.dwellMs * 0.35)));
      if (beat.scroll > 0) await smoothScroll(page, beat.scroll);
      await sleep(Math.max(2200, Math.floor(beat.dwellMs * 0.45)));
      await page.evaluate(async () => {
        const top = window.scrollY * 0.35;
        const steps = 16;
        const start = window.scrollY;
        for (let i = 1; i <= steps; i++) {
          window.scrollTo({
            top: start + ((top - start) * i) / steps,
            behavior: "instant",
          });
          await new Promise((r) => setTimeout(r, 40));
        }
      });
      await sleep(900);
      await clearCaption(page);
      await sleep(250);
    } catch (err) {
      blockers.push(`${demo.id}: ${beat.path} error — ${err.message}`);
      await sleep(beat.dwellMs);
    }
  }

  // End hold on last screen with slogan
  try {
    await ensureCaptionOverlay(page, demo.slogan);
    await sleep(1800);
  } catch {
    /* ignore */
  }

  await page.close();
  await context.close();
  await browser.close();

  const webms = readdirSync(videoDir).filter((f) => f.endsWith(".webm"));
  if (!webms.length) throw new Error(`No webm recorded for ${demo.id}`);
  // Prefer the largest webm (main recording); ignore tiny blanks
  const ranked = webms
    .map((f) => ({ f, size: statSync(join(videoDir, f)).size }))
    .sort((a, b) => b.size - a.size);
  const rawWebm = join(videoDir, ranked[0].f);
  return { rawWebm, blockers };
}

async function webmToMp4(rawWebm, finalMp4) {
  // Probe duration for fade-out
  const probe = await run(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    rawWebm,
  ]);
  const dur = Math.max(1, parseFloat(probe.stdout.trim()) || 60);
  const fadeOutStart = Math.max(0, dur - 0.75).toFixed(2);

  await run(FFMPEG, [
    "-y",
    "-i",
    rawWebm,
    "-vf",
    `fade=t=in:st=0:d=0.4,fade=t=out:st=${fadeOutStart}:d=0.7,format=yuv420p`,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-movflags",
    "+faststart",
    "-an",
    finalMp4,
  ]);
  return finalMp4;
}

async function probeFile(path) {
  const p = await run(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "format=duration,size",
    "-of",
    "json",
    path,
  ]);
  const j = JSON.parse(p.stdout);
  return {
    path,
    duration: parseFloat(j.format?.duration || "0"),
    size: parseInt(j.format?.size || "0", 10) || statSync(path).size,
  };
}

async function main() {
  if (!existsSync(FFMPEG)) throw new Error(`ffmpeg not found at ${FFMPEG}`);
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(RAW_DIR, { recursive: true });

  const health = await fetch(`${BASE}/login`).catch(() => null);
  if (!health || !health.ok) {
    throw new Error(`App not reachable at ${BASE} — start Next.js on :3000 first`);
  }

  const allBlockers = [];
  const results = [];

  for (const demo of DEMOS) {
    console.log(`\n=== Recording ${demo.id} (${demo.role}) ===`);
    const { rawWebm, blockers } = await recordDemo(demo);
    allBlockers.push(...blockers);
    const finalPath = join(OUT_DIR, demo.outName);
    await webmToMp4(rawWebm, finalPath);
    const info = await probeFile(finalPath);
    results.push(info);
    console.log(
      `Wrote ${finalPath} (${(info.size / 1024 / 1024).toFixed(2)} MB, ${info.duration.toFixed(1)}s)`,
    );
  }

  // Business demo: agency-led ops cut with business slogan branding
  console.log("\n=== Building business-demo.mp4 (agency-led ops cut) ===");
  const businessDemo = {
    ...DEMOS.find((d) => d.id === "agency"),
    id: "business",
    slogan: "Ops for venues & agencies",
    outName: "business-demo.mp4",
  };
  // Re-record a slightly longer agency path for business waitlist
  businessDemo.beats = [
    ...businessDemo.beats,
    { path: "/d/agency/invoices", caption: "Close the books cleanly", dwellMs: 10000, scroll: 0.25 },
  ];
  const { rawWebm: bizRaw, blockers: bizBlockers } = await recordDemo(businessDemo);
  allBlockers.push(...bizBlockers);
  const businessOut = join(OUT_DIR, "business-demo.mp4");
  await webmToMp4(bizRaw, businessOut);
  results.push(await probeFile(businessOut));

  console.log("\n========== SUMMARY ==========");
  for (const r of results) {
    console.log(
      `${r.path}\n  duration=${r.duration.toFixed(2)}s  size=${(r.size / 1024 / 1024).toFixed(2)} MB`,
    );
  }
  if (allBlockers.length) {
    console.log("\nBlockers:");
    for (const b of allBlockers) console.log(`  - ${b}`);
  } else {
    console.log("\nNo login/guest blockers.");
  }

  writeFileSync(
    join(OUT_DIR, "manifest.json"),
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        base: BASE,
        videos: results,
        blockers: allBlockers,
        note: "Captions/title burned via Playwright DOM overlay; ffmpeg converts webm→h264 yuv420p.",
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
