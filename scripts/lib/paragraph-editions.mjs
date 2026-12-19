// Pure helpers for scripts/backfill-newsletter-sparks.mjs (ORD-1999).
// Link and date only: nothing from a post body is read.

export const PUBLICATION_ID = "DB7iU1HMVzTT9bI4ec6X"; // paragraph.com/@thezao
export const EDITION_TITLE = /^Year of the ZABAL\b/i;

// One public API item -> a Spark row (kind moment, status ended) or null when not an edition.
export function editionToSpark(item) {
  if (!item || typeof item.title !== "string" || !EDITION_TITLE.test(item.title)) return null;
  const ms = Number(item.publishedAt);
  if (!item.slug || !Number.isFinite(ms) || ms <= 0) return null;
  return {
    kind: "moment",
    status: "ended",
    title: item.title.trim().slice(0, 120),
    link: `https://paragraph.com/@thezao/${item.slug}`,
    occurred_at: new Date(ms).toISOString(),
  };
}

// Editions in date order (oldest first), one per link.
export function editionsFromItems(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const s = editionToSpark(it);
    if (!s || seen.has(s.link)) continue;
    seen.add(s.link);
    out.push(s);
  }
  return out.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
}

// Public, read-only, no key. Pages with the cursor until hasMore is false.
export async function fetchAllPosts(fetchImpl = fetch) {
  const items = [];
  let cursor = null;
  for (let page = 0; page < 100; page++) {
    const qs = new URLSearchParams({ limit: "100" });
    if (cursor) qs.set("cursor", cursor);
    const res = await fetchImpl(`https://public.api.paragraph.com/api/v1/publications/${PUBLICATION_ID}/posts?${qs}`);
    if (!res.ok) throw new Error(`Paragraph feed answered ${res.status}`);
    const json = await res.json();
    items.push(...(json.items ?? []));
    if (!json.pagination?.hasMore || !json.pagination.cursor) return items;
    cursor = json.pagination.cursor;
  }
  throw new Error("Paragraph feed did not end after 100 pages");
}
