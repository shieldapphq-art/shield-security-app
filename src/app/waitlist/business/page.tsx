import { FadeIn, GlowCard } from "@/components/ui/motion";
import { WaitlistForm } from "@/components/waitlist/WaitlistForm";

export default function BusinessWaitlistPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-lg flex-col justify-center px-4 py-12 sm:px-6">
      <FadeIn>
        <div className="text-center">
          <span className="mb-4 inline-block rounded-full glass px-4 py-1.5 text-xs font-medium text-shield-400">
            For venues &amp; agencies
          </span>
          <h1 className="font-display text-4xl font-bold leading-tight text-white sm:text-5xl">
            Run the door. <span className="text-gradient-teal">Not the chaos.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-sm text-base text-zinc-400">
            Join the waitlist for venues and agencies. Book vetted staff, track shifts live, and
            settle up without the paperwork.
          </p>
        </div>
      </FadeIn>

      <FadeIn delay={0.1}>
        <GlowCard className="mt-8 sm:p-8">
          <WaitlistForm
            kind="business"
            videoUrl={process.env.NEXT_PUBLIC_WAITLIST_BUSINESS_VIDEO_URL}
          />
        </GlowCard>
      </FadeIn>
    </main>
  );
}
