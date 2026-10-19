"use client";

import { useEffect, useMemo, useState } from "react";
import { PulseButton } from "@/components/ui/motion";

type Kind = "guard" | "business";
type BusinessRole = "venue" | "agency";

interface WaitlistFormProps {
  kind: Kind;
  /** Direct demo video URL (mp4/HLS) or a YouTube/Vimeo watch/embed link. Empty → placeholder. */
  videoUrl?: string;
}

function isYouTube(url: string): boolean {
  return /youtu\.?be/.test(url);
}

function toYouTubeEmbed(url: string): string {
  const id =
    url.match(/[?&]v=([\w-]{6,})/)?.[1] ||
    url.match(/youtu\.be\/([\w-]{6,})/)?.[1] ||
    url.match(/embed\/([\w-]{6,})/)?.[1];
  return id ? `https://www.youtube.com/embed/${id}?autoplay=1&rel=0` : url;
}

function DemoPlayer({ url, label }: { url: string; label: string }) {
  if (!url) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl glass">
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/[0.06]">
            <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6 text-shield-400">
              <path d="M8 5v14l11-7z" fill="currentColor" />
            </svg>
          </div>
          <p className="font-display text-lg font-semibold text-white">Demo coming soon</p>
          <p className="max-w-xs text-sm text-zinc-400">
            We&apos;re putting the finishing touches on the {label} walkthrough. You&apos;re on the
            list — we&apos;ll send it straight to your inbox.
          </p>
        </div>
      </div>
    );
  }

  if (isYouTube(url)) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          src={toYouTubeEmbed(url)}
          title={`${label} demo`}
          className="absolute inset-0 h-full w-full"
          allow="accelerated-motion; autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
      <video
        src={url}
        controls
        autoPlay
        playsInline
        className="absolute inset-0 h-full w-full object-contain"
      />
    </div>
  );
}

export function WaitlistForm({ kind, videoUrl }: WaitlistFormProps) {
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<BusinessRole>("venue");
  const [status, setStatus] = useState<"idle" | "submitting" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState("web");

  // Capture ?source= (e.g. qr) so we know a flyer/event drove the signup.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const s = params.get("source");
    if (s) setSource(s.slice(0, 60));
  }, []);

  const videoLabel = kind === "guard" ? "guard app" : "operations";

  const segment = useMemo<"guard" | "venue" | "agency">(
    () => (kind === "guard" ? "guard" : role),
    [kind, role],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "submitting") return;
    setError(null);
    setStatus("submitting");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          organization_name: kind === "business" ? organizationName : null,
          email,
          phone,
          segment,
          source,
          referrer: typeof document !== "undefined" ? document.referrer || null : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
        setStatus("idle");
        return;
      }
      setStatus("done");
    } catch {
      setError("Network error. Please try again.");
      setStatus("idle");
    }
  }

  if (status === "done") {
    return (
      <div className="space-y-6">
        <div className="text-center">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full glass px-4 py-1.5 text-xs font-medium text-shield-400">
            <span className="h-1.5 w-1.5 rounded-full bg-shield-400" />
            You&apos;re on the list
          </span>
          <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
            Welcome to Shield HQ
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
            Here&apos;s a quick look at what&apos;s coming. We&apos;ll be in touch the moment early
            access opens.
          </p>
        </div>
        <DemoPlayer url={videoUrl ?? ""} label={videoLabel} />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {kind === "business" && (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] p-1">
          {(["venue", "agency"] as BusinessRole[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`rounded-lg px-4 py-2.5 text-sm font-semibold capitalize transition-all ${
                role === r
                  ? "bg-shield-500 text-white shadow-lg shadow-shield-500/20"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {r === "venue" ? "I run a venue" : "I run an agency"}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="wl-name" className="text-xs font-medium text-zinc-400">
          Full name
        </label>
        <input
          id="wl-name"
          type="text"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Alex Morgan"
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white placeholder-zinc-500 outline-none transition-colors focus:border-shield-400/60 focus:bg-white/[0.06]"
        />
      </div>

      {kind === "business" && (
        <div className="space-y-1.5">
          <label htmlFor="wl-org" className="text-xs font-medium text-zinc-400">
            {role === "venue" ? "Venue name" : "Agency name"}
          </label>
          <input
            id="wl-org"
            type="text"
            autoComplete="organization"
            required
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            placeholder={role === "venue" ? "The Vaults" : "Shield Security Ltd"}
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white placeholder-zinc-500 outline-none transition-colors focus:border-shield-400/60 focus:bg-white/[0.06]"
          />
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="wl-email" className="text-xs font-medium text-zinc-400">
          Email
        </label>
        <input
          id="wl-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white placeholder-zinc-500 outline-none transition-colors focus:border-shield-400/60 focus:bg-white/[0.06]"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wl-phone" className="text-xs font-medium text-zinc-400">
          Phone
        </label>
        <input
          id="wl-phone"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="07123 456789"
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-white placeholder-zinc-500 outline-none transition-colors focus:border-shield-400/60 focus:bg-white/[0.06]"
        />
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <PulseButton
        type="submit"
        variant="primary"
        className="w-full text-base"
        disabled={status === "submitting"}
      >
        {status === "submitting" ? "Joining…" : "Join the waitlist"}
      </PulseButton>

      <p className="text-center text-xs text-zinc-500">
        No spam. We&apos;ll only email you about early access.
      </p>
    </form>
  );
}
