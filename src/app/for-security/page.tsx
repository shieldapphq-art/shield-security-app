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
    title: "Create your profile",
    desc: "Add your SIA licence, experience, and the hourly rate you want. Verification makes venues trust you.",
  },
  {
    step: "02",
    title: "Set your availability",
    desc: "One-off nights or recurring weekly blocks — update anytime from your phone.",
  },
  {
    step: "03",
    title: "Claim shifts you want",
    desc: "Get notified when a nearby venue posts a shift that fits. Accept with one tap.",
  },
  {
    step: "04",
    title: "Check in and work",
    desc: "GPS or selfie check-in on arrival. The venue sees you're on site — no arguments about hours.",
  },
  {
    step: "05",
    title: "Get paid fast",
    desc: "You keep 90% of the rate. Instant payouts available, with a full earnings history in the app.",
  },
];

const criteria = [
  {
    title: "Valid SIA licence",
    desc: "Door Supervisor or Security Guard licence — verified in the app before your first shift.",
  },
  {
    title: "Right to work in the UK",
    desc: "Standard identity and right-to-work check during signup.",
  },
  {
    title: "Smartphone with the app",
    desc: "iOS or Android — you'll use it for check-in, mission chat, and shift management.",
  },
  {
    title: "Bank account for payouts",
    desc: "Payouts go straight to your bank via Stripe. Instant payout available after each shift.",
  },
];

export default function ForSecurityPage() {
  return (
    <MarketingShell
      hero={
        <MarketingHero
          compact
          brand="Shield HQ · For security professionals"
          headline="Keep 90% of what venues pay"
          subhead="No agency taking a third of your wage. Choose your shifts, check in from your phone, and get paid fast."
          primaryCta={{ href: "/signup/personnel", label: "Join as security" }}
          secondaryCta={{ href: "/pitch/security", label: "Download the one-pager" }}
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
              From signup to first payout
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
                Four things and you&apos;re working
              </h2>
              <p className="mt-4 leading-relaxed text-white/55">
                If you hold a valid SIA licence, signup takes about five minutes. Once your licence
                is verified you can start claiming shifts straight away.
              </p>
              <Link
                href="/signup/personnel"
                className="mt-8 inline-flex items-center justify-center rounded-xl bg-shield-500 px-7 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-shield-400"
              >
                Start security signup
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

      {/* Earnings */}
      <section className="border-b border-white/[0.06] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <motion.div {...fadeUp}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-shield-400">
                The maths
              </p>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                Same venue, same shift — more in your pocket
              </h2>
              <p className="mt-4 leading-relaxed text-white/55">
                Agencies typically take 30–40% of what venues pay. Shield HQ takes 10%. On a venue
                paying £18/hr, that&apos;s £16.20 to you instead of £12 — around{" "}
                <span className="font-semibold text-emerald-400">£672 extra per month</span> at 20
                shifts.
              </p>
            </motion.div>
            <motion.div {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.1 }}>
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                <table className="w-full text-sm">
                  <thead className="bg-white/[0.04]">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium text-white/50">Scenario</th>
                      <th className="px-4 py-3 text-center font-medium text-white/50">Agency</th>
                      <th className="px-4 py-3 text-center font-medium text-emerald-400">Shield HQ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-white/80">
                    <tr>
                      <td className="px-4 py-3 text-white/50">You receive per hour</td>
                      <td className="px-4 py-3 text-center">£12</td>
                      <td className="px-4 py-3 text-center font-medium text-emerald-400">£16.20</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 text-white/50">8-hour shift</td>
                      <td className="px-4 py-3 text-center">£96</td>
                      <td className="px-4 py-3 text-center font-medium text-emerald-400">£129.60</td>
                    </tr>
                    <tr className="bg-emerald-500/10">
                      <td className="px-4 py-3 font-semibold text-white">Monthly (20 shifts)</td>
                      <td className="px-4 py-3 text-center font-semibold">£1,920</td>
                      <td className="px-4 py-3 text-center font-semibold text-emerald-400">£2,592</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 sm:py-28">
        <motion.div {...fadeUp} className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Your licence is worth more here
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-white/55">
            Free to join. Five-minute signup. Shifts near you.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup/personnel"
              className="inline-flex w-full items-center justify-center rounded-xl bg-shield-500 px-8 py-4 text-sm font-semibold text-ink-950 transition hover:bg-shield-400 sm:w-auto"
            >
              Join as security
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
