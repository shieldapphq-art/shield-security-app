"use client";

import { PitchLayout } from "@/components/marketing";

export default function SecurityPitchPage() {
  return (
    <PitchLayout
      audience="security"
      subtitle="For security professionals"
      contactEmail="hello@shieldhq.co.uk"
    >
      <section className="mb-10">
        <h2 className="font-display text-2xl font-bold text-[var(--mkt-ink)] print:text-xl">
          Get more shifts. Get paid faster. Work on your terms.
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-[var(--mkt-muted)] print:text-base">
          Shield HQ connects SIA-licensed security professionals directly with Birmingham venues. No
          middleman fees eating your pay. Set your own rates. Choose your own shifts.
        </p>
      </section>

      <section className="mb-10 rounded-xl border border-red-100 bg-red-50/90 p-6 print:bg-red-50">
        <h3 className="mb-3 text-lg font-semibold text-red-800">Tired of this?</h3>
        <ul className="space-y-2 text-red-800/90">
          {[
            "Agencies taking 30–40% of what venues pay for you",
            "Waiting weeks to get paid for shifts you’ve already worked",
            "Getting called at random times for shifts you don’t want",
            "No control over where or when you work",
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1 text-red-500">×</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-10 rounded-xl border border-emerald-100 bg-emerald-50/80 p-6 print:bg-emerald-50">
        <h3 className="mb-4 text-lg font-semibold text-emerald-900">How Shield HQ is different</h3>
        <div className="grid gap-4 md:grid-cols-2">
          {[
            {
              title: "Keep more money",
              desc: "Just a 10% fee from your earnings — far less than the 30–40% agencies take",
            },
            { title: "Get paid fast", desc: "Instant payouts available. Money in your account quickly" },
            { title: "You choose", desc: "Set your availability. Accept only shifts that work for you" },
            {
              title: "Build your rep",
              desc: "Good reviews mean more bookings. Your reputation works for you",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-lg bg-white p-4 shadow-sm ring-1 ring-black/[0.04]">
              <h4 className="font-semibold text-[var(--mkt-ink)]">{item.title}</h4>
              <p className="mt-1 text-sm text-[var(--mkt-muted)]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10">
        <h3 className="mb-4 text-lg font-semibold text-[var(--mkt-ink)]">The maths</h3>
        <div className="overflow-hidden rounded-xl border border-[var(--mkt-border)]">
          <table className="w-full">
            <thead className="bg-black/[0.03]">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-semibold text-[var(--mkt-ink)]">
                  Scenario
                </th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-[var(--mkt-ink)]">
                  Agency
                </th>
                <th className="px-4 py-3 text-center text-sm font-semibold text-emerald-700">
                  Shield HQ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--mkt-border)]">
              <tr>
                <td className="px-4 py-3 text-sm text-[var(--mkt-muted)]">Venue pays per hour</td>
                <td className="px-4 py-3 text-center text-sm">£18</td>
                <td className="px-4 py-3 text-center text-sm font-medium text-emerald-700">£18</td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-sm text-[var(--mkt-muted)]">You receive per hour</td>
                <td className="px-4 py-3 text-center text-sm">£12</td>
                <td className="px-4 py-3 text-center text-sm font-medium text-emerald-700">£16.20</td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-sm text-[var(--mkt-muted)]">8-hour shift earnings</td>
                <td className="px-4 py-3 text-center text-sm">£96</td>
                <td className="px-4 py-3 text-center text-sm font-medium text-emerald-700">£129.60</td>
              </tr>
              <tr className="bg-emerald-50">
                <td className="px-4 py-3 text-sm font-semibold">Monthly (20 shifts)</td>
                <td className="px-4 py-3 text-center text-sm font-semibold">£1,920</td>
                <td className="px-4 py-3 text-center text-sm font-semibold text-emerald-700">£2,592</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-center text-sm text-[var(--mkt-muted)]">
          That&apos;s <span className="font-semibold text-emerald-700">£672 extra per month</span> in
          your pocket
        </p>
      </section>

      <section className="mb-10">
        <h3 className="mb-4 text-lg font-semibold text-[var(--mkt-ink)]">How it works</h3>
        <div className="flex flex-col gap-4 md:flex-row">
          {[
            {
              n: 1,
              title: "Create profile",
              desc: "Add your SIA licence, experience, and set your hourly rate",
            },
            { n: 2, title: "Set availability", desc: "Mark when you’re free to work. Update anytime" },
            {
              n: 3,
              title: "Accept & work",
              desc: "Get notified of shifts, accept ones you want, get paid",
            },
          ].map((s) => (
            <div
              key={s.n}
              className="flex-1 rounded-lg border border-[var(--mkt-border)] bg-[var(--mkt-surface)] p-4 text-center"
            >
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 font-bold text-white">
                {s.n}
              </div>
              <h4 className="font-semibold">{s.title}</h4>
              <p className="mt-1 text-sm text-[var(--mkt-muted)]">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10 rounded-xl border border-[var(--mkt-border)] bg-[var(--mkt-surface)] p-6">
        <h3 className="mb-4 text-lg font-semibold text-[var(--mkt-ink)]">What you need</h3>
        <div className="grid gap-3 md:grid-cols-2">
          {[
            "Valid SIA Door Supervisor or Security Guard licence",
            "Right to work in the UK",
            "Smartphone with the Shield HQ app",
            "Bank account for payments",
          ].map((item) => (
            <div key={item} className="flex items-center gap-3 text-[var(--mkt-ink)]">
              <span className="text-emerald-600">✓</span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-10 rounded-xl bg-emerald-700 p-6 text-white">
        <h3 className="mb-2 text-lg font-semibold">Early adopter bonus</h3>
        <p className="mb-4 text-white/85">Join Shield HQ this month and get:</p>
        <ul className="space-y-2 text-white/95">
          <li className="flex items-center gap-2">
            <span>✓</span> First 5 shifts with 0% fee — you keep 100% of your earnings
          </li>
          <li className="flex items-center gap-2">
            <span>✓</span> Priority listing in venue searches
          </li>
          <li className="flex items-center gap-2">
            <span>✓</span> Direct line to support team
          </li>
        </ul>
      </section>

      <section className="border-t border-[var(--mkt-border)] py-8 text-center">
        <h3 className="text-xl font-bold text-[var(--mkt-ink)]">Ready to earn more?</h3>
        <p className="mt-2 text-[var(--mkt-muted)]">Free to join. Takes 5 minutes.</p>
        <p className="mt-4 text-lg font-semibold text-emerald-700">
          shieldhq.co.uk/signup/personnel
        </p>
      </section>

      <section className="border-t border-[var(--mkt-border)] pt-4 text-center text-sm text-[var(--mkt-muted)]">
        <p>Questions? Contact us:</p>
        <p className="font-medium text-[var(--mkt-ink)]">hello@shieldhq.co.uk</p>
      </section>
    </PitchLayout>
  );
}
