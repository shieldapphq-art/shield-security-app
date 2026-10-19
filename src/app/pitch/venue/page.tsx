"use client";

import { PitchLayout } from "@/components/marketing";

export default function VenuePitchPage() {
  return (
    <PitchLayout audience="venue" subtitle="Security staffing for venues" contactEmail="hello@shieldhq.co.uk">
      <section className="mb-10">
        <h2 className="font-display text-2xl font-bold text-[var(--mkt-ink)] print:text-xl">
          Find verified security staff in minutes, not days
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-[var(--mkt-muted)] print:text-base">
          Shield HQ connects your venue with SIA-licensed security professionals instantly. No more
          phone tag with agencies, no more last-minute scrambles.
        </p>
      </section>

      <section className="mb-10 rounded-xl border border-red-100 bg-red-50/90 p-6 print:bg-red-50">
        <h3 className="mb-3 text-lg font-semibold text-red-800">Sound familiar?</h3>
        <ul className="space-y-2 text-red-800/90">
          {[
            "Door staff calls in sick 2 hours before doors open",
            "Spending hours calling agencies to fill weekend shifts",
            "No idea if the staff showing up are actually SIA licensed",
            "Agency markup makes security your biggest cost",
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1 text-red-500">×</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-10 rounded-xl border border-teal-100 bg-teal-50/80 p-6 print:bg-teal-50">
        <h3 className="mb-4 text-lg font-semibold text-teal-900">How Shield HQ solves this</h3>
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { title: "Instant booking", desc: "Post a shift, get matched with available staff in minutes" },
            { title: "Verified staff", desc: "Every professional has a verified SIA licence on file" },
            {
              title: "Transparent pricing",
              desc: "No fees for venues — the 10% platform fee is deducted from the guard’s earnings",
            },
            { title: "Reviews & ratings", desc: "Book with confidence based on real venue feedback" },
          ].map((item) => (
            <div key={item.title} className="rounded-lg bg-white p-4 shadow-sm ring-1 ring-black/[0.04]">
              <h4 className="font-semibold text-[var(--mkt-ink)]">{item.title}</h4>
              <p className="mt-1 text-sm text-[var(--mkt-muted)]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10">
        <h3 className="mb-4 text-lg font-semibold text-[var(--mkt-ink)]">How it works</h3>
        <div className="flex flex-col gap-4 md:flex-row">
          {[
            { n: 1, title: "Post your shift", desc: "Date, time, number of staff, requirements" },
            { n: 2, title: "Get matched", desc: "See available staff with ratings and experience" },
            { n: 3, title: "Confirm & pay", desc: "One-click booking, secure payment" },
          ].map((s) => (
            <div
              key={s.n}
              className="flex-1 rounded-lg border border-[var(--mkt-border)] bg-[var(--mkt-surface)] p-4 text-center"
            >
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-shield-600 font-bold text-white">
                {s.n}
              </div>
              <h4 className="font-semibold">{s.title}</h4>
              <p className="mt-1 text-sm text-[var(--mkt-muted)]">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10 rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] p-6">
        <h3 className="mb-4 text-lg font-semibold text-[var(--mkt-ink)]">Simple pricing</h3>
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-4xl font-bold text-shield-700">£0</div>
            <p className="text-sm text-[var(--mkt-muted)]">to sign up</p>
          </div>
          <div className="text-2xl text-[var(--mkt-muted)]/40">+</div>
          <div>
            <div className="text-4xl font-bold text-shield-700">10%</div>
            <p className="text-sm text-[var(--mkt-muted)]">from the guard</p>
          </div>
          <div className="max-w-xs">
            <div className="text-lg font-semibold text-[var(--mkt-ink)]">Venues pay nothing extra</div>
            <p className="text-sm text-[var(--mkt-muted)]">
              The 10% fee comes from the guard&apos;s wage. No hidden costs for you.
            </p>
          </div>
        </div>
      </section>

      <section className="mb-10 rounded-xl bg-shield-700 p-6 text-white">
        <h3 className="mb-2 text-lg font-semibold">Early adopter offer</h3>
        <p className="mb-4 text-white/85">Sign up this month and get:</p>
        <ul className="space-y-2 text-white/95">
          <li className="flex items-center gap-2">
            <span>✓</span> First 3 bookings — guards keep 100% of their pay
          </li>
          <li className="flex items-center gap-2">
            <span>✓</span> Priority support during launch
          </li>
          <li className="flex items-center gap-2">
            <span>✓</span> Input on features we build next
          </li>
        </ul>
      </section>

      <section className="border-t border-[var(--mkt-border)] py-8 text-center">
        <h3 className="text-xl font-bold text-[var(--mkt-ink)]">Ready to try Shield HQ?</h3>
        <p className="mt-2 text-[var(--mkt-muted)]">5-minute signup. No commitment.</p>
        <p className="mt-4 text-lg font-semibold text-shield-700">shieldhq.co.uk/signup/venue</p>
      </section>

      <section className="border-t border-[var(--mkt-border)] pt-4 text-center text-sm text-[var(--mkt-muted)]">
        <p>Questions? Contact us:</p>
        <p className="font-medium text-[var(--mkt-ink)]">hello@shieldhq.co.uk</p>
      </section>
    </PitchLayout>
  );
}
