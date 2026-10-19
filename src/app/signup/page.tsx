"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { motion } from "framer-motion";
import { AuthBrandLink } from "@/components/brand/ShieldLogo";
import { trackPageView, trackSignupStarted } from "@/lib/analytics";

const roles = [
  {
    id: "venue" as const,
    label: "Venue",
    description: "Book verified security staff for your venue or event",
    href: "/signup/venue",
    learnHref: "/for-venues",
    icon: (
      <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 21h18M5 21V7a2 2 0 012-2h10a2 2 0 012 2v14M9 21v-4a1 1 0 011-1h4a1 1 0 011 1v4M9 9h.01M15 9h.01M9 13h.01M15 13h.01"
        />
      </svg>
    ),
  },
  {
    id: "personnel" as const,
    label: "Security Professional",
    description: "Claim shifts, check in from your phone, get paid fast",
    href: "/signup/personnel",
    learnHref: "/for-security",
    icon: (
      <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
        />
      </svg>
    ),
  },
];

export default function SignUp() {
  const router = useRouter();

  useEffect(() => {
    trackPageView("signup_role_selection");
  }, []);

  const handleRoleSelect = (role: { id: "venue" | "personnel"; href: string }) => {
    trackSignupStarted(role.id);
    router.push(role.href);
  };

  return (
    <div className="marketing -mt-16 flex min-h-screen">
      {/* Left: brand panel */}
      <div className="relative hidden overflow-hidden lg:flex lg:w-1/2 flex-col justify-center px-12 xl:px-20">
        <Image
          src="/marketing/hero-venue.jpg"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover object-center opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#070a10]/80 via-[#070a10]/70 to-[#070a10]" />
        <motion.div
          className="relative z-10"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
        >
          <AuthBrandLink size="md" className="mb-16" />
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white xl:text-5xl">
            Join Shield HQ
          </h1>
          <p className="mt-4 max-w-sm text-lg text-white/60">
            The security workforce platform — verified staff for venues, fair pay for
            professionals.
          </p>
          <div className="mt-10 space-y-3">
            {["SIA-verified professionals", "Live GPS check-in", "Free for venues — guards keep 90%"].map(
              (item) => (
                <p key={item} className="flex items-center gap-3 text-sm text-white/55">
                  <svg className="h-4 w-4 shrink-0 text-shield-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  {item}
                </p>
              )
            )}
          </div>
        </motion.div>
      </div>

      {/* Right: role selection */}
      <div className="flex flex-1 flex-col justify-center bg-[#070a10] px-6 py-24 sm:px-10 lg:px-12">
        <div className="mx-auto w-full max-w-md">
          <AuthBrandLink size="sm" className="mb-10 lg:hidden" />

          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">
              Create an account
            </h2>
            <p className="mt-2 text-white/50">Choose how you&apos;ll use Shield HQ.</p>

            <div className="mt-8 space-y-4">
              {roles.map((role, i) => (
                <motion.div
                  key={role.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * i }}
                >
                  <button
                    type="button"
                    onClick={() => handleRoleSelect(role)}
                    className="group flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left transition hover:border-shield-500/40 hover:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-shield-500/40 focus:ring-offset-2 focus:ring-offset-[#070a10]"
                  >
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-shield-500/25 bg-shield-500/10 text-shield-400">
                      {role.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-base font-semibold text-white">{role.label}</span>
                      <span className="mt-0.5 block text-sm text-white/50">{role.description}</span>
                    </div>
                    <svg
                      className="h-5 w-5 shrink-0 text-white/30 transition group-hover:translate-x-0.5 group-hover:text-shield-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <p className="mt-2 px-1 text-xs text-white/35">
                    Not sure what you need?{" "}
                    <Link href={role.learnHref} className="font-medium text-shield-400 transition hover:text-shield-300">
                      See requirements
                    </Link>
                  </p>
                </motion.div>
              ))}
            </div>

            <p className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs text-white/35">
              Security agency? Agency accounts are coming soon — join as a security professional in
              the meantime.
            </p>

            <p className="mt-8 text-center text-sm text-white/40">
              Already have an account?{" "}
              <Link href="/login" className="font-medium text-shield-400 transition hover:text-shield-300">
                Log in
              </Link>
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
