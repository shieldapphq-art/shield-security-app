"use client";

/**
 * Shared chrome for the multi-step signup wizards (venue + personnel) — a web
 * port of the mobile signup wizard: numbered progress dots, one step on screen
 * at a time, Back / Next footer, and the same field styling everywhere.
 */

import { motion, AnimatePresence } from "framer-motion";

export const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white placeholder-white/30 transition focus:border-shield-500 focus:outline-none focus:ring-1 focus:ring-shield-500";

export function Label({
  children,
  required,
  optional,
}: {
  children: React.ReactNode;
  required?: boolean;
  optional?: boolean;
}) {
  return (
    <label className="mb-1.5 block text-sm font-medium text-white/70">
      {children}
      {required && <span className="ml-0.5 text-red-400">*</span>}
      {optional && <span className="ml-1 text-xs font-normal text-white/35">(optional)</span>}
    </label>
  );
}

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-4 py-2 text-sm transition ${
        selected
          ? "border-shield-500 bg-shield-500/15 text-shield-300"
          : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

export function WizardProgress({ current, total }: { current: number; total: number }) {
  return (
    <div className="mb-8">
      <div className="flex items-center gap-2">
        {Array.from({ length: total }, (_, i) => {
          const step = i + 1;
          const done = step < current;
          const active = step === current;
          return (
            <div key={step} className="flex flex-1 items-center gap-2">
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition ${
                  done
                    ? "bg-shield-500 text-white"
                    : active
                      ? "border border-shield-500 bg-shield-500/15 text-shield-300"
                      : "border border-white/10 bg-white/[0.03] text-white/30"
                }`}
              >
                {done ? (
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  step
                )}
              </div>
              {step < total && (
                <div className={`h-px flex-1 ${done ? "bg-shield-500/60" : "bg-white/10"}`} />
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs uppercase tracking-wider text-white/35">
        Step {current} of {total}
      </p>
    </div>
  );
}

export function StepPane({
  stepKey,
  title,
  subtitle,
  children,
}: {
  stepKey: string | number;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={stepKey}
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -24 }}
        transition={{ duration: 0.25 }}
      >
        <h2 className="font-display text-xl font-semibold text-white">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-white/50">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </motion.div>
    </AnimatePresence>
  );
}

export function WizardFooter({
  step,
  total,
  onBack,
  onNext,
  nextLabel,
  loading,
  loadingLabel = "Creating account...",
}: {
  step: number;
  total: number;
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
  loading?: boolean;
  loadingLabel?: string;
}) {
  const isLast = step === total;
  return (
    <div className="mt-8 flex items-center gap-3">
      {step > 1 && (
        <button
          type="button"
          onClick={onBack}
          disabled={loading}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-6 py-3 font-medium text-white/70 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Back
        </button>
      )}
      <button
        type="button"
        onClick={onNext}
        disabled={loading}
        className="flex-1 rounded-xl bg-gradient-to-r from-shield-500 to-shield-600 px-6 py-3 font-semibold text-white transition hover:from-shield-600 hover:to-shield-700 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.99]"
      >
        {loading ? loadingLabel : nextLabel ?? (isLast ? "Create Account" : "Next")}
      </button>
    </div>
  );
}

export function SummaryCard({ rows }: { rows: Array<[string, string]> }) {
  const visible = rows.filter(([, v]) => v.trim().length > 0);
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
      <p className="mb-3 text-xs uppercase tracking-wider text-white/35">Your details</p>
      <dl className="space-y-2">
        {visible.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 text-sm">
            <dt className="shrink-0 text-white/45">{k}</dt>
            <dd className="text-right text-white/85">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
