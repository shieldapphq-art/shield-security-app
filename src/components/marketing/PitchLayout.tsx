"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { ShieldLogo } from "@/components/brand/ShieldLogo";
import { MarketingFooter } from "./MarketingFooter";

type PitchLayoutProps = {
  children: ReactNode;
  audience: "venue" | "security";
  subtitle: string;
  contactEmail: string;
};

export function PitchLayout({ children, audience, subtitle, contactEmail }: PitchLayoutProps) {
  const accent = audience === "venue" ? "teal" : "emerald";
  const headerFrom = accent === "teal" ? "from-shield-700" : "from-emerald-700";
  const headerTo = accent === "teal" ? "to-shield-600" : "to-emerald-600";
  const btnClass =
    accent === "teal"
      ? "bg-shield-600 hover:bg-shield-700"
      : "bg-emerald-600 hover:bg-emerald-700";

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search.includes("print=true")) {
      setTimeout(() => window.print(), 500);
    }
  }, []);

  return (
    <div className="marketing marketing-light min-h-screen bg-[var(--mkt-bg)] text-[var(--mkt-ink)] print:bg-white">
      <style jsx global>{`
        @media print {
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .no-print {
            display: none !important;
          }
          .page-break {
            page-break-before: always;
          }
          nav,
          .marketing-nav-spacer {
            display: none !important;
          }
        }
        @page {
          margin: 0.5in;
          size: A4;
        }
      `}</style>

      <header className={`bg-gradient-to-r ${headerFrom} ${headerTo} text-white p-8 print:p-6`}>
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <div>
            <div className="mb-3 no-print">
              <ShieldLogo size="md" />
            </div>
            <h1 className="font-display text-3xl font-bold print:text-2xl">Shield HQ</h1>
            <p className="mt-1 text-white/80">{subtitle}</p>
          </div>
          <div className="text-right text-sm text-white/80">
            <p>Birmingham, UK</p>
            <p>{contactEmail}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-8 py-10 print:p-6">{children}</main>

      <div className="no-print">
        <MarketingFooter />
      </div>

      <div className="no-print fixed bottom-6 right-6 z-40 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => window.print()}
          className={`${btnClass} rounded-lg px-5 py-3 text-sm font-medium text-white shadow-lg transition`}
        >
          Download PDF
        </button>
        <Link
          href="/why-shield"
          className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-[var(--mkt-ink)] shadow-lg ring-1 ring-[var(--mkt-border)] transition hover:bg-[var(--mkt-surface)]"
        >
          Why Shield HQ
        </Link>
        <Link
          href="/"
          className="rounded-lg bg-[var(--mkt-ink)] px-5 py-3 text-sm font-medium text-white shadow-lg transition hover:opacity-90"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
