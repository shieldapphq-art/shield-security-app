"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { MarketingShell, MarketingHero } from "@/components/marketing";

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.5, ease: [0.25, 0.1, 0.25, 1] as const },
};

const steps = [
  {
    step: "01",
    title: "Create your venue profile",
    desc: "Venue name, type, and address. Takes under two minutes — no contracts, no setup fees.",
  },
  {
    step: "02",
    title: "Post a shift",
    desc: "Date, time, headcount, required certifications, and your hourly rate (from £15/hr).",
  },
  {
    step: "03",
    title: "Match verified staff",
    desc: "SIA-licensed professionals nearby get notified instantly. Review profiles, ratings, and experience.",
  },
  {
    step: "04",
    title: "Confirm and pay",
    desc: "One-click booking with card or direct debit. Invoices and spend reports are built in.",
  },
  {
    step: "05",
    title: "Run the night live",
    desc: "GPS or selfie check-in, live cover view, mission chat, and incident reporting — all in one place.",
  },
];

const criteria = [
  {
    title: "Your venue details",
    desc: "Business or venue name, venue type (bar, club, event space), and site address.",
  },
  {
    title: "A booking contact",
    desc: "Someone who can approve bookings and check-ins — usually the ops or general manager.",
  },
  {
    title: "A payment method",
    desc: "Card or direct debit set up before your first booking. You're only charged when you book.",
  },
];

export default function ForVenuesPage() {
  return (
    <MarketingShell
      hero={
        <MarketingHero
          compact
          brand="Shield HQ · For venues"
          headline="Security staffing without the phone tag"
          subhead="Post a shift, match verified SIA professionals in minutes, and run the night from one screen. Free for venues."
          primaryCta={{ href: "/signup/venue", label: "Create your venue account" }}
          secondaryCta={{ href: "/pitch/venue", label: "Download the one-pager" }}
        />
      }
    >
      {/* How it works */}
      <section className="border-b border-white/[0.06] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <motion.div {...fadeUp} className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
              How it works
            </p>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              From empty roster to covered door
            </h2>
          </motion.div>

          <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((item, i) => (
              <motion.div key={item.step} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.06 }}>
                <p className="font-display text-sm font-semibold tracking-widest text-shield-400">
                  {item.step}
                </p>
                <h3 className="mt-3 font-display text-lg font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-white/50">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Criteria */}
      <section className="border-b border-white/[0.06] bg-white/[0.02] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <motion.div {...fadeUp}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
                What you need
              </p>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Signing up takes three things
              </h2>
              <p className="mt-4 leading-relaxed text-white/55">
                No trading history checks, no minimum volume, no contracts. If you run a venue or
                event space in the UK, you can book cover tonight.
              </p>
              <Link
                href="/signup/venue"
                className="mt-8 inline-flex items-center justify-center rounded-xl bg-shield-500 px-7 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-shield-400"
              >
                Start venue signup
              </Link>
            </motion.div>

            <div className="space-y-4">
              {criteria.map((item, i) => (
                <motion.div
                  key={item.title}
                  {...fadeUp}
                  transition={{ ...fadeUp.transition, delay: i * 0.08 }}
                  className="flex gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-shield-500/25 bg-shield-500/10">
                    <svg className="h-5 w-5 text-shield-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">{item.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-white/50">{item.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="border-b border-white/[0.06] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <motion.div {...fadeUp}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
                Pricing
              </p>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Free for venues. Really.
              </h2>
              <p className="mt-4 leading-relaxed text-white/55">
                You pay the guard&apos;s hourly rate and nothing else. The 10% platform fee comes from
                the guard&apos;s side — no subscriptions, no booking fees, no hidden costs.
              </p>
            </motion.div>
            <motion.div {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.1 }}>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 text-center">
                  <p className="font-display text-4xl font-bold text-shield-400">£0</p>
                  <p className="mt-1 text-sm text-white/50">platform fee for venues</p>
                </div>
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 text-center">
                  <p className="font-display text-4xl font-bold text-white">£15+</p>
                  <p className="mt-1 text-sm text-white/50">per hour minimum rate</p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 sm:py-28">
        <motion.div {...fadeUp} className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Cover your next shift with Shield HQ
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-white/55">
            Two-minute signup. Post your first shift tonight.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup/venue"
              className="inline-flex w-full items-center justify-center rounded-xl bg-shield-500 px-8 py-4 text-sm font-semibold text-ink-950 transition hover:bg-shield-400 sm:w-auto"
            >
              Create your venue account
            </Link>
            <Link
              href="/how-it-works"
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-8 py-4 text-sm font-semibold text-white transition hover:bg-white/[0.08] sm:w-auto"
            >
              See the full flow
            </Link>
          </div>
        </motion.div>
      </section>
    </MarketingShell>
  );
}
