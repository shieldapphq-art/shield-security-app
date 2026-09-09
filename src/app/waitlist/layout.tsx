import type { Metadata } from "next";
import Link from "next/link";
import { FloatingOrb } from "@/components/ui/motion";
import { ShieldLogo } from "@/components/brand/ShieldLogo";

export const metadata: Metadata = {
  title: "Join the Shield HQ waitlist",
  description:
    "Be first to get Shield HQ — the modern way to run security work. Join the waitlist for guards, venues and agencies.",
  robots: { index: false, follow: false },
};

export default function WaitlistLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="fixed inset-0 -z-10">
        <div className="gradient-bg absolute inset-0" />
        <div className="mesh-gradient absolute inset-0" />
        <FloatingOrb size={420} color="teal" className="absolute -left-40 top-24" delay={0} />
        <FloatingOrb size={320} color="cyan" className="absolute right-0 top-1/2" delay={2} />
        <FloatingOrb size={260} color="teal" className="absolute left-1/3 bottom-10" delay={4} />
        <div className="grid-pattern absolute inset-0 opacity-30" />
      </div>

      <header className="mx-auto flex max-w-lg items-center justify-center px-4 pt-8">
        <Link href="/" aria-label="Shield HQ home" className="transition-opacity hover:opacity-90">
          <ShieldLogo size="lg" priority />
        </Link>
      </header>

      {children}
    </div>
  );
}
