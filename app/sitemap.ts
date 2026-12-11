import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { getPlatformFeatures } from "@/lib/features";

// Read per request: /book is listed only while online booking is enabled (lib/flags.ts).
export const dynamic = "force-dynamic";

/**
 * Auto-generated sitemap served at /sitemap.xml
 *
 * Add new routes here as pages are created.
 * For programmatic pages (e.g. /tours/[slug]), map over your data source.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const features = await getPlatformFeatures();

  // ── Static routes ─────────────────────────────────────────────────────────
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    ...(features.onlineBooking
      ? [
          {
            url: `${SITE_URL}/book`,
            lastModified: now,
            changeFrequency: "monthly" as const,
            priority: 0.8,
          },
        ]
      : []),
    {
      url: `${SITE_URL}/about`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/gallery`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];

  // ── Programmatic routes (tours) ───────────────────────────────────────────
  // When you have a data source (CMS / DB), replace this stub:
  //
  // const tours = await fetchAllTours();
  // const tourRoutes: MetadataRoute.Sitemap = tours.map((tour) => ({
  //   url: `${SITE_URL}/tours/${tour.slug}`,
  //   lastModified: new Date(tour.updatedAt),
  //   changeFrequency: "weekly",
  //   priority: 0.8,
  // }));
  //
  // return [...staticRoutes, ...tourRoutes];

  return staticRoutes;
}
