import { httpsHref } from "./safe-href.ts";

/**
 * The repo link of an open source Hearth, or none. A Hearth can be of that type with no repo
 * saved (ZAO CreatorZ is), and a link without an address broke its whole page (27 Dec 2026).
 */
export function repoLink(meta: unknown): { label: string; href: string }[] {
  const { repo_url, repo_owner, repo_name } = (meta ?? {}) as { repo_url?: unknown; repo_owner?: unknown; repo_name?: unknown };
  const href = typeof repo_url === "string" ? httpsHref(repo_url) : null;
  if (!href) return [];
  return [{ label: repo_owner && repo_name ? `${repo_owner}/${repo_name}` : "GitHub", href }];
}
