"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ShieldLogo } from "@/components/brand/ShieldLogo";

const LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/why-shield", label: "Why Shield HQ" },
  { href: "/for-venues", label: "For Venues" },
  { href: "/for-security", label: "For Security" },
];

export function MarketingNav() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <nav
      className={`marketing fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled || open
          ? "border-b border-white/[0.08] bg-[#070a10]/85 backdrop-blur-xl shadow-lg shadow-black/20"
          : "border-b border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="inline-flex items-center transition-opacity hover:opacity-90" prefetch={false}>
          <ShieldLogo size="md" priority />
        </Link>

        <div className="hidden md:flex items-center gap-1">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              className={`rounded-lg px-3 py-2 text-sm transition hover:bg-white/[0.06] ${
                pathname === link.href ? "text-white font-medium" : "text-white/60 hover:text-white"
              }`}
            >
              {link.label}
            </Link>
          ))}

          <div className="mx-2 h-5 w-px bg-white/15" />

          <Link
            href="/login"
            prefetch={false}
            className="rounded-lg px-3 py-2 text-sm text-white/60 transition hover:bg-white/[0.06] hover:text-white"
          >
            Log in
          </Link>
          <Link href="/signup" prefetch={false}>
            <span className="inline-block rounded-xl bg-shield-500 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-shield-400">
              Sign up
            </span>
          </Link>
        </div>

        <button
          type="button"
          className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg text-white"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-white/[0.08] bg-[#070a10]/95 px-4 py-4 backdrop-blur-xl">
          <div className="flex flex-col gap-1">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                className="rounded-lg px-3 py-3 text-sm font-medium text-white hover:bg-white/[0.06]"
              >
                {link.label}
              </Link>
            ))}
            <div className="my-2 h-px bg-white/[0.08]" />
            <Link href="/login" prefetch={false} className="rounded-lg px-3 py-3 text-sm text-white/60">
              Log in
            </Link>
            <Link
              href="/signup"
              prefetch={false}
              className="mt-1 rounded-xl bg-shield-500 px-4 py-3 text-center text-sm font-semibold text-ink-950"
            >
              Sign up
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
