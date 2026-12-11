import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/**
 * Auto-generated robots.txt served at /robots.txt
 *
 * Allows crawlers on the public site and points them to the sitemap.
 * The admin panel and its API are blocked, and so are customer manage links
 * (/booking/<token>). /api/media/ stays crawlable so gallery images can appear
 * in image search.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api/admin/", "/booking/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
