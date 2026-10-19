import type { MetadataRoute } from "next";

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://shieldhq.co.uk";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: Array<{ path: string; priority: number }> = [
    { path: "/", priority: 1 },
    { path: "/for-venues", priority: 0.9 },
    { path: "/for-security", priority: 0.9 },
    { path: "/how-it-works", priority: 0.8 },
    { path: "/why-shield", priority: 0.8 },
    { path: "/signup", priority: 0.8 },
    { path: "/waitlist", priority: 0.7 },
    { path: "/faqs", priority: 0.6 },
    { path: "/help", priority: 0.6 },
    { path: "/support", priority: 0.6 },
    { path: "/sia-licensing", priority: 0.5 },
    { path: "/careers", priority: 0.4 },
    { path: "/partners", priority: 0.4 },
    { path: "/privacy", priority: 0.3 },
    { path: "/terms", priority: 0.3 },
  ];

  const lastModified = new Date();
  return pages.map(({ path, priority }) => ({
    url: `${siteUrl}${path}`,
    lastModified,
    changeFrequency: "weekly" as const,
    priority,
  }));
}
