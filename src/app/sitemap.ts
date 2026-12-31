import type { MetadataRoute } from "next";
import { loadPublicHearthsResult } from "@/lib/public-hearths";
import { canonicalOrigin } from "@/lib/origin";

const BASE = canonicalOrigin();

// Dynamic sitemap: the static marketing/product routes + every public Hearth.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    "", "/explore", "/listen", "/features", "/start", "/demo", "/blog",
    "/manifesto", "/zao", "/help", "/colabs", "/privacy", "/terms",
  ].map(
    (p) => ({ url: `${BASE}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 }),
  );

  // When the list is unavailable the sitemap carries the static routes only (the read
  // is logged in loadPublicHearthsResult, which never throws).
  const list = await loadPublicHearthsResult();
  const hearths: MetadataRoute.Sitemap = list.hearths.map((c) => ({
    url: `${BASE}/c/${c.slug}`,
    lastModified: c.updated_at,
    changeFrequency: "daily" as const,
    priority: 0.6,
  }));

  return [...staticRoutes, ...hearths];
}
