import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { getPublishedHampers } from "@/lib/hampers";
import { getPublishedBrochures } from "@/lib/brochures";
import { getPublishedPortfolioItems } from "@/lib/portfolio";
import { listPublicPosts } from "@/lib/blog/posts";

// Cached for a day: every regeneration wakes the Neon compute. Admin edits
// refresh it on demand (see src/lib/revalidate.ts).
export const revalidate = 86400;

const STATIC_ROUTES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/hampers", changeFrequency: "weekly", priority: 0.9 },
  { path: "/services", changeFrequency: "monthly", priority: 0.8 },
  { path: "/portfolio", changeFrequency: "weekly", priority: 0.7 },
  { path: "/brochures", changeFrequency: "monthly", priority: 0.7 },
  { path: "/about-us", changeFrequency: "yearly", priority: 0.5 },
  { path: "/contact-us", changeFrequency: "yearly", priority: 0.6 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.1 },
  { path: "/terms-of-service", changeFrequency: "yearly", priority: 0.1 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // A database that is down must not take the sitemap with it.
  const [hampers, brochures, portfolio, posts] = await Promise.all([
    getPublishedHampers().catch(() => []),
    getPublishedBrochures().catch(() => []),
    getPublishedPortfolioItems().catch(() => []),
    listPublicPosts().catch(() => null),
  ]);

  const now = new Date();
  // The brochures page changes when its newest edition does.
  const brochuresUpdated = brochures.length
    ? new Date(
        Math.max(...brochures.map((b) => new Date(b.updatedAt).getTime()))
      )
    : now;

  return [
    ...STATIC_ROUTES.map((route) => ({
      url: `${SITE_URL}${route.path === "/" ? "" : route.path}`,
      lastModified: route.path === "/brochures" ? brochuresUpdated : now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...hampers.map((hamper) => ({
      url: `${SITE_URL}/hampers/${hamper.slug}`,
      lastModified: new Date(hamper.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    ...blogEntries(posts),
    ...portfolio.map((item) => ({
      url: `${SITE_URL}/portfolio/${item.id}`,
      lastModified: new Date(item.updatedAt),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}

/**
 * The blog index and every indexable, self-canonical post. Left out entirely
 * when the posts could not be read, so the rest of the sitemap still serves.
 */
function blogEntries(posts: Awaited<ReturnType<typeof listPublicPosts>> | null): MetadataRoute.Sitemap {
  if (posts === null) return [];
  const modified = (p: (typeof posts)[number]) => new Date(p.contentUpdatedAt ?? p.publishedAt ?? p.updatedAt);
  const listed = posts.filter((p) => !p.noindex && !p.canonicalUrl);
  const newest = listed.length ? new Date(Math.max(...listed.map((p) => modified(p).getTime()))) : new Date();
  return [
    { url: `${SITE_URL}/blog`, lastModified: newest, changeFrequency: "weekly", priority: 0.7 },
    ...listed.map((p) => ({
      url: `${SITE_URL}/blog/${p.slug}`,
      lastModified: modified(p),
      changeFrequency: "monthly" as const,
      priority: 0.6,
      ...(p.coverUrl ? { images: [p.coverUrl] } : {}),
    })),
  ];
}
