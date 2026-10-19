"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import { MarketingShell, MarketingHero } from "@/components/marketing";

type UserType = "venue" | "security";

const benefits = {
  venue: {
    title: "For Venues",
    subtitle: "Find verified security staff in minutes",
    description:
      "Shield HQ connects your venue with SIA-licensed professionals instantly. No more phone tag with agencies, no more last-minute scrambles.",
    problems: [
      "Door staff calls in sick 2 hours before doors open",
      "Spending hours calling agencies to fill weekend shifts",
      "No idea if the staff showing up are actually SIA licensed",
      "Agency markup makes security your biggest cost",
    ],
    solutions: [
      { title: "Instant booking", desc: "Post a shift, get matched with available staff in minutes" },
      { title: "Verified staff", desc: "Every professional has a verified SIA licence on file" },
      { title: "Free for venues", desc: "No venue fees — the 10% platform fee comes from the guard’s earnings" },
      { title: "Reviews & ratings", desc: "Book with confidence based on real venue feedback" },
    ],
    howItWorks: [
      { step: 1, title: "Post your shift", desc: "Date, time, headcount, requirements" },
      { step: 2, title: "Get matched", desc: "See available staff with ratings and experience" },
      { step: 3, title: "Confirm & pay", desc: "One-click booking, secure payment" },
    ],
    cta: { text: "Get started as a venue", href: "/signup/venue" },
    pdfLink: "/pitch/venue",
  },
  security: {
    title: "For Security Personnel",
    subtitle: "Get more shifts. Get paid faster. Work on your terms.",
    description:
      "Shield HQ connects SIA-licensed professionals directly with Birmingham venues. Set your rates. Choose your shifts. Keep more of what venues pay.",
    problems: [
      "Agencies taking 30–40% of what venues pay for you",
      "Waiting weeks to get paid for shifts you’ve already worked",
      "Getting called at random times for shifts you don’t want",
      "No control over where or when you work",
    ],
    solutions: [
      { title: "Keep more money", desc: "Only a 10% fee from your earnings — far less than typical agencies" },
      { title: "Get paid fast", desc: "Instant payouts available. Money in your account quickly" },
      { title: "You choose", desc: "Set availability. Accept only shifts that work for you" },
      { title: "Build your rep", desc: "Good reviews mean more bookings. Your reputation works for you" },
    ],
    howItWorks: [
      { step: 1, title: "Create profile", desc: "SIA licence, experience, and your hourly rate" },
      { step: 2, title: "Set availability", desc: "Mark when you’re free. Update anytime" },
      { step: 3, title: "Accept & work", desc: "Get notified, accept what you want, get paid" },
    ],
    cta: { text: "Join as security", href: "/signup/personnel" },
    pdfLink: "/pitch/security",
  },
};

export default function WhyShieldPage() {
  const [activeTab, setActiveTab] = useState<UserType>("venue");
  const data = benefits[activeTab];

  return (
    <MarketingShell
      hero={
        <MarketingHero
          compact
          headline="Why Shield HQ?"
          subhead="The platform built for venues and SIA professionals — one marketplace, clear ops, fair pay."
          primaryCta={{ href: "/pitch/venue", label: "Venue one-pager" }}
          secondaryCta={{ href: "/pitch/security", label: "Security one-pager" }}
        />
      }
    >
      {/* Tabs */}
      <div className="sticky top-16 z-20 border-b border-[var(--mkt-border)] bg-[var(--mkt-bg)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl gap-1 px-4 py-3 sm:px-6">
          {(Object.keys(benefits) as UserType[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`rounded-lg px-4 py-2.5 text-sm font-medium transition ${
                activeTab === key
                  ? "bg-shield-500 text-ink-950"
                  : "text-[var(--mkt-muted)] hover:bg-white/[0.06] hover:text-[var(--mkt-ink)]"
              }`}
            >
              {benefits[key].title}
            </button>
          ))}
        </div>
      </div>

      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <h2 className="font-display text-2xl font-semibold sm:text-3xl">{data.subtitle}</h2>
            <p className="mt-3 max-w-2xl text-[var(--mkt-muted)] leading-relaxed">{data.description}</p>

            <div className="mt-10 rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-6 sm:p-8">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-red-400">
                Sound familiar?
              </h3>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {data.problems.map((problem) => (
                  <li key={problem} className="flex items-start gap-2 text-sm text-red-200/70">
                    <span className="mt-0.5 text-red-500">×</span>
                    {problem}
                  </li>
                ))}
              </ul>
            </div>

            <h3 className="mt-12 font-display text-xl font-semibold">How Shield HQ solves this</h3>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {data.solutions.map((solution) => (
                <div
                  key={solution.title}
                  className="rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] p-5"
                >
                  <h4 className="font-semibold text-[var(--mkt-ink)]">{solution.title}</h4>
                  <p className="mt-1 text-sm text-[var(--mkt-muted)]">{solution.desc}</p>
                </div>
              ))}
            </div>

            {activeTab === "security" && (
              <div className="mt-12">
                <h3 className="font-display text-xl font-semibold">The maths</h3>
                <div className="mt-4 overflow-hidden rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)]">
                  <table className="w-full text-sm">
                    <thead className="bg-white/[0.04]">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium text-[var(--mkt-muted)]">
                          Scenario
                        </th>
                        <th className="px-4 py-3 text-center font-medium text-[var(--mkt-muted)]">
                          Agency
                        </th>
                        <th className="px-4 py-3 text-center font-medium text-emerald-400">
                          Shield HQ
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--mkt-border)]">
                      <tr>
                        <td className="px-4 py-3 text-[var(--mkt-muted)]">Venue pays per hour</td>
                        <td className="px-4 py-3 text-center">£18</td>
                        <td className="px-4 py-3 text-center font-medium text-emerald-400">£18</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3 text-[var(--mkt-muted)]">You receive per hour</td>
                        <td className="px-4 py-3 text-center">£12</td>
                        <td className="px-4 py-3 text-center font-medium text-emerald-400">£16.20</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3 text-[var(--mkt-muted)]">8-hour shift</td>
                        <td className="px-4 py-3 text-center">£96</td>
                        <td className="px-4 py-3 text-center font-medium text-emerald-400">£129.60</td>
                      </tr>
                      <tr className="bg-emerald-500/10">
                        <td className="px-4 py-3 font-semibold">Monthly (20 shifts)</td>
                        <td className="px-4 py-3 text-center font-semibold">£1,920</td>
                        <td className="px-4 py-3 text-center font-semibold text-emerald-400">
                          £2,592
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="mt-4 text-center text-[var(--mkt-muted)]">
                  That&apos;s{" "}
                  <span className="font-semibold text-emerald-400">£672 extra per month</span> in
                  your pocket
                </p>
              </div>
            )}

            <h3 className="mt-12 font-display text-xl font-semibold">How it works</h3>
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              {data.howItWorks.map((step) => (
                <div
                  key={step.step}
                  className="rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] p-6 text-center"
                >
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-shield-500 text-sm font-bold text-ink-950">
                    {step.step}
                  </div>
                  <h4 className="mt-4 font-semibold">{step.title}</h4>
                  <p className="mt-1 text-sm text-[var(--mkt-muted)]">{step.desc}</p>
                </div>
              ))}
            </div>

            <div className="mt-12 flex flex-col items-center justify-center gap-3 border-t border-[var(--mkt-border)] pt-10 sm:flex-row">
              <Link
                href={data.cta.href}
                className="inline-flex w-full items-center justify-center rounded-xl bg-shield-500 px-6 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-shield-400 sm:w-auto"
              >
                {data.cta.text}
              </Link>
              <Link
                href={data.pdfLink}
                className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] px-6 py-3.5 text-sm font-semibold transition hover:bg-white/[0.06] sm:w-auto"
              >
                Download one-pager
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Soft “next” line instead of purple roadmap */}
      <section className="border-t border-[var(--mkt-border)] bg-[var(--mkt-surface)] py-14">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <p className="text-sm font-medium uppercase tracking-wide text-shield-400">What&apos;s next</p>
          <p className="mt-3 text-[var(--mkt-muted)] leading-relaxed">
            We&apos;re expanding beyond booking — quieter guest-list tools, faster incident response,
            and ops features that keep nights safer. Start with staffing that already works.
          </p>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-2xl px-4 text-center sm:px-6">
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">
            Join the future of security staffing
          </h2>
          <p className="mt-3 text-[var(--mkt-muted)]">
            Whether you run a venue or work the door — Shield HQ has the tools you need.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup/venue"
              className="inline-flex w-full items-center justify-center rounded-xl bg-shield-500 px-6 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-shield-400 sm:w-auto"
            >
              I&apos;m a venue
            </Link>
            <Link
              href="/signup/personnel"
              className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] px-6 py-3.5 text-sm font-semibold transition hover:bg-white/[0.06] sm:w-auto"
            >
              I&apos;m security
            </Link>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
