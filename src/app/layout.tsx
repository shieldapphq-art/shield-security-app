import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import dynamic from "next/dynamic";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#080a0f",
};

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || "https://shieldhq.co.uk";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Shield HQ — Venue & Security Marketplace",
    template: "%s — Shield HQ",
  },
  description:
    "Connect venues with verified security personnel and agencies. Post needs, set availability, book with confidence.",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
  openGraph: {
    type: "website",
    siteName: "Shield HQ",
    url: siteUrl,
    title: "Shield HQ — Venue & Security Marketplace",
    description:
      "Connect venues with verified security personnel and agencies. Post needs, set availability, book with confidence.",
    images: [{ url: "/shield-hq-logo.png", width: 1024, height: 1024, alt: "Shield HQ" }],
  },
  twitter: {
    card: "summary",
    title: "Shield HQ — Venue & Security Marketplace",
    description:
      "Connect venues with verified security personnel and agencies. Post needs, set availability, book with confidence.",
    images: ["/shield-hq-logo.png"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Shield HQ",
  },
  formatDetection: { telephone: false, email: false },
};

import { AuthProvider } from "@/components/auth/AuthProvider";
import { AppNav } from "@/components/auth/AppNav";
import { NotificationProvider } from "@/contexts/NotificationContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ToastProvider } from "@/components/ui/Toast";

const CallShell = dynamic(
  () => import("@/components/calling/CallShell").then((m) => m.CallShell)
);

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${plusJakarta.variable}`}>
      <body className="min-h-screen font-sans">
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <NotificationProvider>
                <CallShell>
                  <AppNav />
                  <main className="pt-16">{children}</main>
                </CallShell>
              </NotificationProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
