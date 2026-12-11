import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';
import type { NextConfig } from "next";

initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      // Basic security headers on every response (no full CSP yet: docs/known-issues.md).
      // The site is never framed; Turnstile and the Maps embed are frames *inside* our pages,
      // which frame-ancestors doesn't affect.
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // The customer manage link carries its token in the URL: never leak it in a Referer
      // header, never index it (docs/booking-feature.md §7). Listed after the rule above,
      // so its Referrer-Policy wins (for the same key, the last matching rule applies).
      {
        source: "/booking/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
