import type { MetadataRoute } from "next";
import { loadPublicHearths } from "@/lib/public-hearths";
import { canonicalOrigin } from "@/lib/origin";

const BASE = canonicalOrigin();

// Dynamic sitemap: the static marketing/product routes + every public Hearth.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    "", "/explore", "/features", "/start", "/demo", "/blog",
    "/manifesto", "/zao", "/help", "/colabs", "/privacy", "/terms",
  ].map(
    (p) => ({ url: `${BASE}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 }),
  );

  let hearths: MetadataRoute.Sitemap = [];
  try {
    hearths = (await loadPublicHearths()).map((c) => ({
      url: `${BASE}/c/${c.slug}`,
      lastModified: c.updated_at,
      changeFrequency: "daily" as const,
      priority: 0.6,
    }));
  } catch {
    // sitemap should never break the build
  }

  return [...staticRoutes, ...hearths];
}
