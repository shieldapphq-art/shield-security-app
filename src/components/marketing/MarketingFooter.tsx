import Link from "next/link";
import { ShieldLogo } from "@/components/brand/ShieldLogo";

export function MarketingFooter() {
  return (
    <footer className="border-t border-[var(--mkt-border)] bg-[var(--mkt-surface)]">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-5">
          <div className="col-span-2 sm:col-span-1">
            <ShieldLogo size="lg" />
            <p className="mt-3 text-sm leading-relaxed text-[var(--mkt-muted)]">
              The modern security workforce platform. Connecting venues with verified professionals across the UK.
            </p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-medium text-[var(--mkt-ink)]">Platform</h4>
            <div className="space-y-2 text-sm text-[var(--mkt-muted)]">
              <Link href="/for-venues" className="block transition hover:text-[var(--mkt-ink)]">
                For Venues
              </Link>
              <Link href="/for-security" className="block transition hover:text-[var(--mkt-ink)]">
                For Security
              </Link>
              <Link href="/how-it-works" className="block transition hover:text-[var(--mkt-ink)]">
                How it Works
              </Link>
              <Link href="/why-shield" className="block transition hover:text-[var(--mkt-ink)]">
                Why Shield HQ
              </Link>
            </div>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-medium text-[var(--mkt-ink)]">Resources</h4>
            <div className="space-y-2 text-sm text-[var(--mkt-muted)]">
              <Link href="/pitch/venue" className="block transition hover:text-[var(--mkt-ink)]">
                Venue Guide
              </Link>
              <Link href="/pitch/security" className="block transition hover:text-[var(--mkt-ink)]">
                Security Guide
              </Link>
              <Link href="/sia-licensing" className="block transition hover:text-[var(--mkt-ink)]">
                SIA Licensing
              </Link>
              <Link href="/faqs" className="block transition hover:text-[var(--mkt-ink)]">
                FAQs
              </Link>
            </div>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-medium text-[var(--mkt-ink)]">Account</h4>
            <div className="space-y-2 text-sm text-[var(--mkt-muted)]">
              <Link href="/login" className="block transition hover:text-[var(--mkt-ink)]">
                Log in
              </Link>
              <Link href="/signup" className="block transition hover:text-[var(--mkt-ink)]">
                Sign up
              </Link>
            </div>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-medium text-[var(--mkt-ink)]">Company</h4>
            <div className="space-y-2 text-sm text-[var(--mkt-muted)]">
              <a href="mailto:hello@shieldhq.co.uk" className="block transition hover:text-[var(--mkt-ink)]">
                Contact
              </a>
              <Link href="/careers" className="block transition hover:text-[var(--mkt-ink)]">
                Careers
              </Link>
              <span className="block text-[var(--mkt-muted)]/70">Birmingham, UK</span>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[var(--mkt-border)] pt-6 text-xs text-[var(--mkt-muted)] sm:flex-row">
          <span>© {new Date().getFullYear()} Shield HQ. Security staffing for the modern era.</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="transition hover:text-[var(--mkt-ink)]">
              Privacy
            </Link>
            <Link href="/terms" className="transition hover:text-[var(--mkt-ink)]">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
