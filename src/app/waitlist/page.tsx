"use client";

import Link from "next/link";
import { FadeIn } from "@/components/ui/motion";

export default function WaitlistHubPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-lg flex-col justify-center px-4 py-12 sm:px-6">
      <FadeIn>
        <div className="text-center">
          <h1 className="font-display text-4xl font-bold leading-tight text-white sm:text-5xl">
            Be first on <span className="text-gradient-teal">Shield HQ</span>
          </h1>
          <p className="mx-auto mt-4 max-w-sm text-base text-zinc-400">
            The modern way to run security work. Pick your path and join the waitlist.
          </p>
        </div>
      </FadeIn>

      <FadeIn delay={0.1}>
        <div className="mt-10 space-y-4">
          <Link
            href="/waitlist/guard"
            className="group flex items-center justify-between rounded-2xl glass glass-hover p-6"
          >
            <div>
              <p className="font-display text-lg font-semibold text-white">I&apos;m a guard</p>
              <p className="mt-1 text-sm text-zinc-400">Find better work. Get booked faster.</p>
            </div>
            <span className="text-shield-400 transition-transform group-hover:translate-x-1">→</span>
          </Link>

          <Link
            href="/waitlist/business"
            className="group flex items-center justify-between rounded-2xl glass glass-hover p-6"
          >
            <div>
              <p className="font-display text-lg font-semibold text-white">
                I run a venue or agency
              </p>
              <p className="mt-1 text-sm text-zinc-400">Run the door, not the chaos.</p>
            </div>
            <span className="text-shield-400 transition-transform group-hover:translate-x-1">→</span>
          </Link>
        </div>
      </FadeIn>
    </main>
  );
}
