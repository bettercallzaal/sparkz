// Public lists, kept between visitors so the database can sleep. Neon bills the time it is
// awake and only sleeps after about five quiet minutes, so one read per visit kept it up all
// day and used the whole December allowance (Zaal, 30 Dec 2026).
//
// Only for reads that are the same for everybody. A viewer's blocks are applied after, live.
// Every write to one of these tables clears the saved copy at once (clearPublicCacheAfter,
// called from getServiceClient), so a hidden, removed or edited Hearth does not wait.

export const PUBLIC_TAG = "public-hearths";
/** For changes made outside the app (SQL by hand, a script): how old a list can get. */
export const PUBLIC_SECONDS = 1800;

// Outside a running Next server (tests, scripts) there is no cache to keep things in.
const inNext = () => !!process.env.NEXT_RUNTIME;

/** Runs `read` once and shares the answer. `read` must throw on failure: a throw is not saved. */
export async function cachedPublicRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  if (!inNext()) return read();
  const { unstable_cache } = await import("next/cache");
  return unstable_cache(read, ["public-read", key], { revalidate: PUBLIC_SECONDS, tags: [PUBLIC_TAG] })();
}

const PUBLIC_WRITE = /^\s*(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"?(?:hearths|hearth_backers|meme_receipts|admin_settings)"?(?:\s|$)/i;

/** True for a statement that changes something the public lists show. */
export const changesPublicLists = (sql: string): boolean => PUBLIC_WRITE.test(sql);

/** Call after a statement has run. Never throws: the write itself already worked. */
export async function clearPublicCacheAfter(sql: string): Promise<void> {
  if (!inNext() || !changesPublicLists(sql)) return;
  try {
    const { revalidateTag } = await import("next/cache");
    revalidateTag(PUBLIC_TAG, { expire: 0 });
  } catch (err) {
    console.error("[sparkz:public-cache.clear]", err);
  }
}
