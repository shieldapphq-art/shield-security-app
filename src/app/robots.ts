import type { MetadataRoute } from "next";

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://shieldhq.co.uk";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/admin",
          "/d/",
          "/dashboard",
          "/auth/",
          "/gate",
          "/checkout",
          "/chat",
          "/verification",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
