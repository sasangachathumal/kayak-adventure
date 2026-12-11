import { getSiteSettings } from "@/lib/content";
import { getPlatformFeatures } from "@/lib/features";
import { FeaturesProvider } from "@/components/shared/FeaturesProvider";
import { DEFAULT_SEO, buildLocalBusinessJsonLd } from "@/lib/seo";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import {
  Geist_Mono,
  Inter,
  Permanent_Marker,
  Playfair_Display,
} from "next/font/google";
import "./globals.css";

// ─── Fonts ───────────────────────────────────────────────────────────────────

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

// Monospace font, used via Tailwind's `font-mono` (mapped in globals.css)
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const playfairDisplay = Playfair_Display({
  variable: "--font-serif",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const permanentMarker = Permanent_Marker({
  variable: "--font-logo",
  weight: "400",
  subsets: ["latin"],
});

// ─── Root metadata (inherited by all pages unless overridden) ─────────────────
export const metadata: Metadata = DEFAULT_SEO;

// ─── Layout ───────────────────────────────────────────────────────────────────
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Neither throws: settings fall back to DEFAULT_SETTINGS, features to off
  const [settings, features] = await Promise.all([getSiteSettings(), getPlatformFeatures()]);
  // Escape "<" so admin-edited values can't close the <script> tag
  const jsonLd = JSON.stringify(buildLocalBusinessJsonLd(settings)).replace(/</g, "\\u003c");

  return (
    <html
      lang="en"
      className={cn(
        "h-full",
        "scroll-smooth",
        "antialiased",
        geistMono.variable,
        inter.variable,
        playfairDisplay.variable,
        permanentMarker.variable,
        "font-sans"
      )}
    >
      <head>
        {/* ── JSON-LD Structured Data ─────────────────────────────────────── */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <FeaturesProvider value={features}>{children}</FeaturesProvider>
      </body>
    </html>
  );
}
