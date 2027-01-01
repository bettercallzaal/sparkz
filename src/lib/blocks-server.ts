import { getServiceClient } from "@/lib/supabase/server";
import { viewerIdentity } from "@/lib/moderation";
import type { SessionClaims } from "@/lib/session";

// The identities the viewer has blocked (user_blocks, migration 0009), for the read
// filters: Home, Explore, the activity strip, a Hearth page and its Sparks. Signed out
// is an empty set. A failed read is logged and also gives an empty set: the filter is a
// courtesy to the viewer, and the page must still render.
const LIMIT = 500;

export async function blockedOwners(claims: SessionClaims | null, options: { throwOnError?: boolean } = {}): Promise<Set<string>> {
  const me = viewerIdentity(claims);
  if (!me) return new Set();
  try {
    const db = getServiceClient();
    const ids = new Set<string>();
    for (let offset = 0; ; offset += LIMIT) {
      const { data, error } = await db.from("user_blocks")
        .select("blocked_id")
        .eq("blocker_id", me)
        .order("blocked_id", { ascending: true })
        .range(offset, offset + LIMIT - 1);
      if (error) {
        console.error("[sparkz:blocks.read]", error);
        if (options.throwOnError) throw new Error("Could not load blocked owners");
        return new Set();
      }
      const page = (data as { blocked_id: string }[]) ?? [];
      page.forEach((row) => ids.add(row.blocked_id));
      if (page.length < LIMIT) return ids;
    }
  } catch (err) {
    console.error("[sparkz:blocks.read]", err);
    if (options.throwOnError) throw new Error("Could not load blocked owners");
    return new Set();
  }
}
