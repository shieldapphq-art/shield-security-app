"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { MarketingShell, MarketingHero } from "@/components/marketing";

const venueSteps = [
  {
    step: 1,
    title: "Create your venue profile",
    desc: "Add your venue name, type, location, and any compliance requirements. Under two minutes.",
  },
  {
    step: 2,
    title: "Post a shift request",
    desc: "Date, time, headcount, certifications (e.g. SIA Door Supervisor), and the hourly rate.",
  },
  {
    step: 3,
    title: "Get matched with available staff",
    desc: "Browse verified, SIA-licensed professionals — profiles, ratings, and experience.",
  },
  {
    step: 4,
    title: "Book with one click",
    desc: "Send an offer. Once accepted, both sides see the confirmed booking on their calendar.",
  },
  {
    step: 5,
    title: "Track and manage everything",
    desc: "Live check-ins, spend visibility, and ratings after the shift — all in one place.",
  },
];

const guardSteps = [
  {
    step: 1,
    title: "Sign up and verify your SIA licence",
    desc: "Add licence details, experience, and your preferred rate. Verification helps you stand out.",
  },
  {
    step: 2,
    title: "Set your availability",
    desc: "One-off nights or recurring weekly blocks. Update anytime from your phone.",
  },
  {
    step: 3,
    title: "Get notified of matching shifts",
    desc: "When a venue posts a shift that fits, you get notified. Accept with one tap.",
  },
  {
    step: 4,
    title: "Work the shift",
    desc: "Check in on arrival (GPS or selfie). The venue sees you’re on site in real time.",
  },
  {
    step: 5,
    title: "Get paid and build your reputation",
    desc: "You keep 90%. Ratings and reviews help top venues book you again.",
  },
];

function Timeline({
  title,
  subtitle,
  steps,
  accent,
}: {
  title: string;
  subtitle: string;
  steps: typeof venueSteps;
  accent: "teal" | "emerald";
}) {
  const stepColor = accent === "teal" ? "text-shield-400" : "text-emerald-400";
  const dot = accent === "teal" ? "bg-shield-500" : "bg-emerald-500";
  const line = accent === "teal" ? "from-shield-500/40" : "from-emerald-500/40";

  return (
    <div>
      <h2 className="font-display text-2xl font-semibold sm:text-3xl">{title}</h2>
      <p className="mt-2 text-[var(--mkt-muted)]">{subtitle}</p>

      <div className="relative mt-10">
        <div
          className={`absolute left-[11px] top-2 bottom-2 hidden w-px bg-gradient-to-b ${line} to-transparent sm:block`}
        />
        <ol className="space-y-8">
          {steps.map((item, i) => (
            <motion.li
              key={item.step}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: i * 0.05 }}
              className="flex gap-5"
            >
              <div className={`relative z-10 mt-1.5 h-6 w-6 shrink-0 rounded-full ${dot}`} />
              <div>
                <p className={`text-xs font-semibold tracking-wide uppercase ${stepColor}`}>
                  Step {item.step}
                </p>
                <h3 className="mt-1 font-display text-lg font-semibold">{item.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--mkt-muted)]">{item.desc}</p>
              </div>
            </motion.li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export default function HowItWorks() {
  return (
    <MarketingShell
      hero={
        <MarketingHero
          compact
          headline="How Shield HQ works"
          subhead="From signup to your first shift — venues find cover and guards find work on one platform."
          primaryCta={{ href: "/signup/venue", label: "I need staff" }}
          secondaryCta={{ href: "/signup/personnel", label: "I'm SIA licensed" }}
        />
      }
    >
      <section className="border-b border-[var(--mkt-border)] py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-16 px-4 sm:px-6 lg:grid-cols-2 lg:gap-20">
          <Timeline
            title="For venues"
            subtitle="Find verified security staff in minutes"
            steps={venueSteps}
            accent="teal"
          />
          <Timeline
            title="For security professionals"
            subtitle="Get more shifts and keep more of your pay"
            steps={guardSteps}
            accent="emerald"
          />
        </div>
      </section>

      <section className="border-b border-[var(--mkt-border)] bg-[var(--mkt-surface)] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="font-display text-center text-2xl font-semibold sm:text-3xl">
            Simple, honest pricing
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-center text-[var(--mkt-muted)]">
            No subscriptions, no hidden fees, no contracts.
          </p>
          <div className="mx-auto mt-10 grid max-w-2xl gap-6 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--mkt-border)] bg-[var(--mkt-bg)] p-6 text-center">
              <p className="font-display text-4xl font-bold text-shield-400">£0</p>
              <p className="mt-1 text-sm font-medium text-[var(--mkt-ink)]">For venues</p>
              <p className="mt-3 text-xs leading-relaxed text-[var(--mkt-muted)]">
                Free to post shifts, browse staff, and manage bookings. No venue fees.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--mkt-border)] bg-[var(--mkt-bg)] p-6 text-center">
              <p className="font-display text-4xl font-bold text-emerald-400">10%</p>
              <p className="mt-1 text-sm font-medium text-[var(--mkt-ink)]">Guard fee</p>
              <p className="mt-3 text-xs leading-relaxed text-[var(--mkt-muted)]">
                A small cut from the guard&apos;s earnings — far less than typical agency markups.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-2xl px-4 text-center sm:px-6">
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">Ready to get started?</h2>
          <p className="mt-2 text-[var(--mkt-muted)]">
            Join Shield HQ and see how easy security staffing can be.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup/venue"
              className="inline-flex w-full items-center justify-center rounded-xl bg-shield-500 px-6 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-shield-400 sm:w-auto"
            >
              I need security staff
            </Link>
            <Link
              href="/signup/personnel"
              className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] px-6 py-3.5 text-sm font-semibold transition hover:bg-white/[0.06] sm:w-auto"
            >
              I&apos;m SIA licensed
            </Link>
          </div>
          <p className="mt-4 text-xs text-[var(--mkt-muted)]">
            Questions? See our{" "}
            <Link href="/faqs" className="font-medium text-shield-400 hover:underline">
              FAQs
            </Link>{" "}
            or email{" "}
            <a href="mailto:hello@shieldhq.co.uk" className="font-medium text-shield-400 hover:underline">
              hello@shieldhq.co.uk
            </a>
          </p>
        </div>
      </section>
    </MarketingShell>
  );
}
