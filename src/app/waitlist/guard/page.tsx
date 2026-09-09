import { FadeIn, GlowCard } from "@/components/ui/motion";
import { WaitlistForm } from "@/components/waitlist/WaitlistForm";

export default function GuardWaitlistPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-lg flex-col justify-center px-4 py-12 sm:px-6">
      <FadeIn>
        <div className="text-center">
          <span className="mb-4 inline-block rounded-full glass px-4 py-1.5 text-xs font-medium text-shield-400">
            For security professionals
          </span>
          <h1 className="font-display text-4xl font-bold leading-tight text-white sm:text-5xl">
            Work smarter. <span className="text-gradient-teal">Get booked.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-sm text-base text-zinc-400">
            Join the Shield HQ waitlist for security pros. Real shifts, fast pay, no middleman
            chaos.
          </p>
        </div>
      </FadeIn>

      <FadeIn delay={0.1}>
        <GlowCard className="mt-8 sm:p-8">
          <WaitlistForm kind="guard" videoUrl={process.env.NEXT_PUBLIC_WAITLIST_GUARD_VIDEO_URL} />
        </GlowCard>
      </FadeIn>
    </main>
  );
}
