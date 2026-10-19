"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { motion } from "framer-motion";
import { trackPageView } from "@/lib/analytics";
import { MarketingShell } from "@/components/marketing";

/* ---------- shared frames ---------- */

function PhoneFrame({
  children,
  className = "",
  width = 290,
}: {
  children: ReactNode;
  className?: string;
  width?: number;
}) {
  return (
    <div className={`relative ${className}`} style={{ width }}>
      <div
        className="relative overflow-hidden rounded-[44px] border border-white/10 bg-[#0a0e15] shadow-[0_40px_80px_-24px_rgba(0,0,0,0.8)]"
        style={{ aspectRatio: "290/600" }}
      >
        <div className="pointer-events-none absolute inset-0 rounded-[44px] ring-1 ring-inset ring-white/5" />
        {/* notch */}
        <div className="absolute left-1/2 top-2.5 z-20 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />
        <div className="h-full w-full pt-10">{children}</div>
      </div>
    </div>
  );
}

function BrowserFrame({ children, url }: { children: ReactNode; url: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0a0e15] shadow-[0_48px_100px_-28px_rgba(0,0,0,0.85)]">
      <div className="flex items-center gap-3 border-b border-white/[0.07] bg-white/[0.03] px-4 py-3">
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </div>
        <div className="mx-auto flex h-6 w-full max-w-sm items-center justify-center rounded-md bg-white/[0.05] text-[11px] text-white/40">
          {url}
        </div>
        <div className="w-10" />
      </div>
      {children}
    </div>
  );
}

/* ---------- phone screens ---------- */

function GuardShiftScreen() {
  return (
    <div className="flex h-full flex-col px-4 pb-5 text-white">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-shield-400">
            Tonight · 21:00–03:00
          </p>
          <h3 className="mt-1 font-display text-[17px] font-semibold leading-tight">
            Door Supervisor
          </h3>
          <p className="text-[12px] text-white/50">The Night Owl · Digbeth</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          ON SITE
        </span>
      </div>

      {/* map strip */}
      <div className="relative mt-4 h-24 overflow-hidden rounded-xl border border-white/[0.07] bg-[#0f1520]">
        <svg className="absolute inset-0 h-full w-full opacity-25" viewBox="0 0 100 60" preserveAspectRatio="none">
          <path d="M0 30 H100 M50 0 V60 M20 0 V60 M80 0 V60 M0 12 H100 M0 48 H100" stroke="#2a3444" strokeWidth="1" />
          <path d="M0 60 L100 0" stroke="#2a3444" strokeWidth="1.5" />
        </svg>
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="h-3 w-3 rounded-full bg-shield-400 shadow-[0_0_12px_rgba(45,212,191,0.9)]" />
          <div className="absolute -inset-2 animate-ping rounded-full bg-shield-400/25" />
        </div>
        <span className="absolute bottom-1.5 right-2 rounded bg-black/50 px-1.5 py-0.5 text-[8px] text-white/60">
          Inside geofence
        </span>
      </div>

      {/* timeline */}
      <div className="mt-4 space-y-2.5">
        {[
          { label: "Checked in", value: "21:58", ok: true },
          { label: "Venue confirmed arrival", value: "22:01", ok: true },
          { label: "Shift ends", value: "03:00", ok: false },
        ].map((row) => (
          <div key={row.label} className="flex items-center gap-2.5">
            <span
              className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[9px] font-bold ${
                row.ok ? "bg-shield-500/20 text-shield-400" : "border border-white/15 text-white/30"
              }`}
            >
              {row.ok ? "✓" : ""}
            </span>
            <span className="flex-1 text-[12px] text-white/70">{row.label}</span>
            <span className={`text-[12px] font-medium ${row.ok ? "text-white" : "text-white/40"}`}>
              {row.value}
            </span>
          </div>
        ))}
      </div>

      {/* mission chat preview */}
      <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.04] p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40">Mission chat</p>
        <div className="mt-2 flex items-start gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[9px] font-bold text-white/70">
            V
          </div>
          <div className="rounded-lg rounded-tl-none bg-white/[0.06] px-2.5 py-1.5">
            <p className="text-[11px] leading-snug text-white/75">
              Busy queue building — second on the door in 10.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-auto rounded-xl border border-white/[0.07] bg-white/[0.04] p-3.5">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-white/40">Tonight&apos;s earnings</p>
            <p className="mt-0.5 font-display text-xl font-semibold">£129.60</p>
          </div>
          <span className="rounded-lg bg-shield-500 px-3 py-1.5 text-[11px] font-semibold text-ink-950">
            £18 / hr
          </span>
        </div>
      </div>
    </div>
  );
}

function VenueLiveScreen() {
  return (
    <div className="flex h-full flex-col px-4 pb-5 text-white">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-shield-400">Live</p>
      <h3 className="mt-1 font-display text-[17px] font-semibold">Tonight&apos;s cover</h3>
      <p className="text-[12px] text-white/50">6 booked · 6 on site</p>
      <div className="mt-4 space-y-2">
        {[
          { name: "Marcus T.", role: "Door Supervisor", time: "21:58" },
          { name: "Aisha K.", role: "Door Supervisor", time: "21:54" },
          { name: "Daniel O.", role: "Security Guard", time: "22:02" },
          { name: "Priya S.", role: "Security Guard", time: "21:49" },
        ].map((g) => (
          <div
            key={g.name}
            className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.04] px-3 py-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-shield-500/15 text-[11px] font-bold text-shield-400">
              {g.name.slice(0, 1)}
            </div>
            <div className="flex-1">
              <p className="text-[12px] font-semibold leading-tight">{g.name}</p>
              <p className="text-[10px] text-white/45">{g.role}</p>
            </div>
            <div className="text-right">
              <span className="mb-0.5 ml-auto block h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <p className="text-[10px] text-white/50">{g.time}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-auto rounded-xl bg-shield-500 py-2.5 text-center text-[12px] font-semibold text-ink-950">
        Open mission control
      </div>
    </div>
  );
}

function PaymentsScreen() {
  return (
    <div className="flex h-full flex-col px-4 pb-5 text-white">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-shield-400">Wallet</p>
      <h3 className="mt-1 font-display text-[26px] font-semibold">£1,286.40</h3>
      <p className="text-[12px] text-white/50">Available for payout</p>
      <button className="mt-3 rounded-xl bg-shield-500 py-2.5 text-[12px] font-semibold text-ink-950">
        Instant payout
      </button>
      <p className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-white/40">Recent</p>
      <div className="mt-2 space-y-2">
        {[
          { venue: "The Night Owl", amount: "+£129.60", date: "Fri 12 Sep" },
          { venue: "PRYZM Birmingham", amount: "+£162.00", date: "Sat 6 Sep" },
          { venue: "Lab11", amount: "+£144.00", date: "Fri 5 Sep" },
          { venue: "The Mill", amount: "+£129.60", date: "Sat 30 Aug" },
        ].map((row) => (
          <div
            key={row.date}
            className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.04] px-3 py-2.5"
          >
            <div>
              <p className="text-[12px] font-semibold">{row.venue}</p>
              <p className="text-[10px] text-white/45">{row.date}</p>
            </div>
            <span className="text-[12px] font-semibold text-emerald-400">{row.amount}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- dashboard mock ---------- */

function DashboardMock() {
  return (
    <BrowserFrame url="shieldhq.app/d/venue/live">
      <div className="flex h-[380px] sm:h-[440px]">
        {/* sidebar */}
        <div className="hidden w-44 shrink-0 flex-col border-r border-white/[0.06] bg-white/[0.02] p-3 sm:flex">
          <p className="px-2 pb-3 font-display text-sm font-bold text-white">Shield HQ</p>
          {["Overview", "Live tonight", "Bookings", "Find staff", "Incidents", "Spend"].map((item, i) => (
            <span
              key={item}
              className={`rounded-lg px-2 py-1.5 text-[12px] ${
                i === 1 ? "bg-shield-500/15 font-medium text-shield-400" : "text-white/50"
              }`}
            >
              {item}
            </span>
          ))}
        </div>

        {/* main */}
        <div className="flex-1 overflow-hidden p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-display text-base font-semibold text-white">Live tonight</h4>
              <p className="text-[12px] text-white/45">Fri 18 Sep · The Night Owl</p>
            </div>
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              6 of 6 on site
            </span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { label: "On site", value: "6" },
              { label: "Checked in avg", value: "21:56" },
              { label: "Tonight's spend", value: "£864" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
                <p className="text-[10px] uppercase tracking-wider text-white/40">{stat.label}</p>
                <p className="mt-1 font-display text-lg font-semibold text-white">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-5">
            {/* guard list */}
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3 lg:col-span-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">On the door</p>
              <div className="mt-2 space-y-1.5">
                {[
                  { name: "Marcus Thompson", role: "Door Supervisor · SIA", time: "21:58" },
                  { name: "Aisha Khan", role: "Door Supervisor · SIA", time: "21:54" },
                  { name: "Daniel Okafor", role: "Security Guard · SIA", time: "22:02" },
                ].map((g) => (
                  <div key={g.name} className="flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-2.5 py-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-shield-500/15 text-[10px] font-bold text-shield-400">
                      {g.name.slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-white">{g.name}</p>
                      <p className="truncate text-[10px] text-white/40">{g.role}</p>
                    </div>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    <span className="text-[11px] text-white/50">{g.time}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* attention feed */}
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3 lg:col-span-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Attention</p>
              <div className="mt-2 space-y-1.5">
                <div className="rounded-lg border border-shield-500/20 bg-shield-500/[0.08] px-2.5 py-2">
                  <p className="text-[11px] font-medium text-shield-300">Selfie check-in to review</p>
                  <p className="text-[10px] text-white/40">Priya S. · 2 min ago</p>
                </div>
                <div className="rounded-lg bg-white/[0.03] px-2.5 py-2">
                  <p className="text-[11px] font-medium text-white/80">All roles filled for Sat</p>
                  <p className="text-[10px] text-white/40">Booking #2481</p>
                </div>
                <div className="rounded-lg bg-white/[0.03] px-2.5 py-2">
                  <p className="text-[11px] font-medium text-white/80">Invoice paid — £1,240</p>
                  <p className="text-[10px] text-white/40">Direct debit</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </BrowserFrame>
  );
}

/* ---------- page ---------- */

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.6, ease: [0.25, 0.1, 0.25, 1] as const },
};

export default function Home() {
  useEffect(() => {
    trackPageView("home");
  }, []);

  return (
    <MarketingShell>
      {/* ============ HERO ============ */}
      <section className="relative overflow-hidden">
        {/* photo atmosphere */}
        <div className="absolute inset-0">
          <Image
            src="/marketing/hero-venue.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-center opacity-[0.22]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070a10]/60 via-[#070a10]/85 to-[#070a10]" />
        </div>
        <div className="mkt-grid absolute inset-0 opacity-40 [mask-image:radial-gradient(70%_60%_at_50%_35%,black,transparent)]" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 pb-20 pt-32 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-40">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
          >
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-shield-400">
              <span className="h-1.5 w-1.5 rounded-full bg-shield-400" />
              Security workforce platform
            </p>
            <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.06] tracking-tight text-white sm:text-5xl lg:text-6xl">
              The enterprise platform for venue security.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/60">
              Shield HQ connects venues with verified, SIA-licensed professionals — book cover in
              minutes, track every check-in live, and pay with a clean paper trail.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/signup/venue"
                className="inline-flex items-center justify-center rounded-xl bg-shield-500 px-7 py-3.5 text-sm font-semibold text-ink-950 shadow-[0_8px_32px_-8px_rgba(20,184,166,0.55)] transition hover:bg-shield-400"
              >
                Book security staff
              </Link>
              <Link
                href="/signup/personnel"
                className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-7 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:border-white/25 hover:bg-white/[0.08]"
              >
                I&apos;m SIA licensed
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-3 text-[13px] text-white/45">
              {["SIA verified staff", "Live GPS check-in", "Stripe payments"].map((item) => (
                <span key={item} className="flex items-center gap-2">
                  <svg className="h-4 w-4 text-shield-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  {item}
                </span>
              ))}
            </div>
          </motion.div>

          {/* hero phone */}
          <motion.div
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.15, ease: [0.25, 0.1, 0.25, 1] }}
            className="relative mx-auto hidden lg:block"
          >
            <div className="absolute -inset-16 -z-10 rounded-full bg-shield-500/[0.12] blur-3xl" />
            <PhoneFrame className="rotate-[2.5deg]" width={300}>
              <GuardShiftScreen />
            </PhoneFrame>

            {/* floating cards */}
            <motion.div
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.7, duration: 0.6 }}
              className="absolute -left-48 top-36 w-52 rounded-2xl border border-white/10 bg-[#0d1219]/95 p-4 shadow-2xl backdrop-blur"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15">
                  <svg className="h-4 w-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <div>
                  <p className="text-[12px] font-semibold text-white">Check-in approved</p>
                  <p className="text-[10px] text-white/45">Marcus T. · 21:58</p>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.9, duration: 0.6 }}
              className="absolute -right-36 bottom-32 w-48 rounded-2xl border border-white/10 bg-[#0d1219]/95 p-4 shadow-2xl backdrop-blur"
            >
              <p className="text-[10px] uppercase tracking-wider text-white/40">Shift filled</p>
              <p className="mt-1 font-display text-lg font-semibold text-white">4 min 12 s</p>
              <p className="text-[10px] text-emerald-400">Posted → confirmed</p>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* ============ STAT BAND ============ */}
      <section className="border-y border-white/[0.06] bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-white/[0.06] px-4 sm:px-6 lg:grid-cols-4 lg:divide-x">
          {[
            { value: "100%", label: "SIA-verified professionals" },
            { value: "< 5 min", label: "to post a shift" },
            { value: "£0", label: "platform fee for venues" },
            { value: "24/7", label: "live ops visibility" },
          ].map((stat) => (
            <div key={stat.label} className="px-2 py-8 text-center lg:py-10">
              <p className="font-display text-3xl font-semibold text-white">{stat.value}</p>
              <p className="mt-1 text-[13px] text-white/45">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ============ DASHBOARD ============ */}
      <section className="relative overflow-hidden py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
              For venues
            </p>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Mission control for the night
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-white/55">
              Every guard, every check-in, every pound — live on one screen. Approve selfie
              arrivals, watch the geofence, and settle invoices without the paperwork.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1] }}
            className="relative mx-auto mt-14 max-w-5xl"
          >
            <div className="absolute -inset-x-8 -top-8 bottom-0 -z-10 rounded-[2rem] bg-gradient-to-b from-shield-500/[0.08] to-transparent blur-2xl" />
            <DashboardMock />
          </motion.div>

          <div className="mx-auto mt-14 grid max-w-5xl gap-8 sm:grid-cols-3">
            {[
              {
                title: "Book in minutes",
                desc: "Post role, time, and rate. Verified staff nearby get notified instantly.",
              },
              {
                title: "Verify arrival",
                desc: "GPS geofence or selfie check-in — you choose, you approve.",
              },
              {
                title: "Pay with a paper trail",
                desc: "Card or direct debit, invoices and spend reports built in.",
              },
            ].map((item, i) => (
              <motion.div key={item.title} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.08 }}>
                <div className="h-px w-10 bg-shield-500" />
                <h3 className="mt-4 font-display text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-white/50">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ MOBILE APPS ============ */}
      <section className="relative border-t border-white/[0.06] py-24 sm:py-32">
        <div className="mkt-grid absolute inset-0 opacity-30 [mask-image:radial-gradient(60%_50%_at_50%_50%,black,transparent)]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
              The app
            </p>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">
              One app for the whole night
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-white/55">
              Guards run their shift, venues watch the door, and payouts land fast — iOS and
              Android.
            </p>
          </motion.div>

          <div className="mt-16 flex flex-wrap items-end justify-center gap-8 lg:gap-14">
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: 0.1 }}
              className="origin-bottom"
            >
              <PhoneFrame width={250} className="-rotate-3">
                <VenueLiveScreen />
              </PhoneFrame>
              <p className="mt-5 text-center text-sm font-medium text-white/60">Venue · live cover</p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7 }}
              className="z-10"
            >
              <PhoneFrame width={280}>
                <GuardShiftScreen />
              </PhoneFrame>
              <p className="mt-5 text-center text-sm font-medium text-white/60">Guard · live shift</p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: 0.2 }}
            >
              <PhoneFrame width={250} className="rotate-3">
                <PaymentsScreen />
              </PhoneFrame>
              <p className="mt-5 text-center text-sm font-medium text-white/60">Guard · fast payouts</p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ============ DUAL AUDIENCE ============ */}
      <section className="border-t border-white/[0.06] py-24 sm:py-32">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-2">
          {[
            {
              eyebrow: "For venues",
              title: "Fill the door without the phone tag",
              desc: "Stop calling agencies at 6pm on a Friday. Post once, match verified staff, and see everything from booking to check-in in one place.",
              points: [
                "Verified SIA licences before anyone takes a shift",
                "Geofence or selfie check-in you approve",
                "Free for venues — guards pay a 10% fee",
                "Spend dashboard, invoices, and direct debit",
              ],
              cta: { href: "/for-venues", label: "More for venues" },
            },
            {
              eyebrow: "For security professionals",
              title: "Keep 90% of what venues pay",
              desc: "No agency taking a third of your wage. Choose the shifts you want, check in from your phone, and get paid fast.",
              points: [
                "Set your availability and claim shifts nearby",
                "£15/hr minimum on every booking",
                "Instant payouts to your bank",
                "Ratings that get you booked again",
              ],
              cta: { href: "/for-security", label: "More for security" },
            },
          ].map((card, i) => (
            <motion.div
              key={card.eyebrow}
              {...fadeUp}
              transition={{ ...fadeUp.transition, delay: i * 0.1 }}
              className="group relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-8 sm:p-10"
            >
              <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-shield-500/[0.07] blur-3xl" />
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
                {card.eyebrow}
              </p>
              <h3 className="mt-4 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {card.title}
              </h3>
              <p className="mt-4 leading-relaxed text-white/55">{card.desc}</p>
              <ul className="mt-7 space-y-3.5">
                {card.points.map((point) => (
                  <li key={point} className="flex items-start gap-3 text-[15px] text-white/70">
                    <svg
                      className="mt-0.5 h-5 w-5 shrink-0 text-shield-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    {point}
                  </li>
                ))}
              </ul>
              <Link
                href={card.cta.href}
                className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-shield-400 transition hover:text-shield-300"
              >
                {card.cta.label}
                <span aria-hidden>→</span>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ============ TRUST ============ */}
      <section className="border-t border-white/[0.06] bg-white/[0.02] py-24 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <motion.div {...fadeUp} className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
              Trust & compliance
            </p>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Built like the venues you run
            </h2>
          </motion.div>

          <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "SIA verification",
                desc: "Licence checks on every professional before they can accept a single shift.",
              },
              {
                title: "Live check-in",
                desc: "GPS geofence or venue-approved selfie — always know who is on site.",
              },
              {
                title: "Secure payments",
                desc: "Stripe-powered card and direct debit with full invoice history.",
              },
              {
                title: "Incident reporting",
                desc: "Log and review incidents with a timestamped, auditable trail.",
              },
            ].map((item, i) => (
              <motion.div key={item.title} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.06 }}>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-shield-500/25 bg-shield-500/10">
                  <svg className="h-5 w-5 text-shield-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                    />
                  </svg>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-white/50">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FINAL CTA ============ */}
      <section className="relative overflow-hidden py-28 sm:py-36">
        <div className="absolute inset-0">
          <Image src="/marketing/hero-venue.jpg" alt="" fill sizes="100vw" className="object-cover opacity-[0.14]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#070a10] via-[#070a10]/80 to-[#070a10]" />
        </div>
        <motion.div {...fadeUp} className="relative mx-auto max-w-3xl px-4 text-center sm:px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Ready when the doors open
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-white/55">
            Join Shield HQ — free for venues, fair for security professionals. Live in Birmingham,
            expanding across the UK.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup/venue"
              className="inline-flex w-full items-center justify-center rounded-xl bg-shield-500 px-8 py-4 text-sm font-semibold text-ink-950 shadow-[0_8px_32px_-8px_rgba(20,184,166,0.55)] transition hover:bg-shield-400 sm:w-auto"
            >
              Book security staff
            </Link>
            <Link
              href="/signup/personnel"
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-8 py-4 text-sm font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08] sm:w-auto"
            >
              I&apos;m SIA licensed
            </Link>
          </div>
        </motion.div>
      </section>
    </MarketingShell>
  );
}
