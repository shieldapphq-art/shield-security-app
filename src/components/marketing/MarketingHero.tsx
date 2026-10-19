"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";

type MarketingHeroProps = {
  brand?: string;
  headline: string;
  subhead: string;
  primaryCta?: { href: string; label: string };
  secondaryCta?: { href: string; label: string };
  /** Compact height for inner pages */
  compact?: boolean;
  imageSrc?: string;
  imageAlt?: string;
};

export function MarketingHero({
  brand = "Shield HQ",
  headline,
  subhead,
  primaryCta,
  secondaryCta,
  compact = false,
  imageSrc = "/marketing/hero-venue.jpg",
  imageAlt = "Nightlife venue entrance at dusk",
}: MarketingHeroProps) {
  return (
    <section
      className={`relative flex w-full items-end overflow-hidden ${
        compact ? "min-h-[52vh] sm:min-h-[48vh]" : "min-h-[100svh]"
      }`}
    >
      <Image
        src={imageSrc}
        alt={imageAlt}
        fill
        priority
        sizes="100vw"
        className="object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#070a10] via-[#070a10]/80 to-[#070a10]/55" />
      <div className="absolute inset-0 bg-[#070a10]/35" />

      <div
        className={`relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 ${
          compact ? "pb-14 pt-28 sm:pb-16" : "pb-20 pt-32 sm:pb-28"
        }`}
      >
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
          className="max-w-2xl"
        >
          <p className="font-display text-sm font-semibold tracking-[0.18em] text-white/90 uppercase sm:text-base">
            {brand}
          </p>
          <h1
            className={`mt-4 font-display font-semibold tracking-tight text-white ${
              compact ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl lg:text-6xl"
            }`}
          >
            {headline}
          </h1>
          <p className={`mt-4 max-w-xl text-white/75 ${compact ? "text-base" : "text-lg"}`}>{subhead}</p>

          {(primaryCta || secondaryCta) && (
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              {primaryCta && (
                <Link
                  href={primaryCta.href}
                  className="inline-flex items-center justify-center rounded-xl bg-shield-500 px-6 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-shield-400"
                >
                  {primaryCta.label}
                </Link>
              )}
              {secondaryCta && (
                <Link
                  href={secondaryCta.href}
                  className="inline-flex items-center justify-center rounded-xl border border-white/30 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/10"
                >
                  {secondaryCta.label}
                </Link>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}
