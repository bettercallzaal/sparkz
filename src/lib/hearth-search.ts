import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { publicHearth, PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { isListedHearth } from "@/lib/hearth-lifecycle";
import { withoutBlocked } from "@/lib/moderation";
import type { Hearth } from "@/lib/supabase/types";

// Server-side search across public Hearths by name and description (bio), for /search.
// /explore already filters the whole directory in the browser; this is the server read,
// so a search can be linked to and works without loading every Hearth first.

export const SEARCH_MAX = 80;
// Rows read per column. Two columns, so at most twice this before de-duplication.
export const SEARCH_LIMIT = 50;

// The ?q= value: trimmed, 1 to 80 characters.
export const searchQuerySchema = z.string().trim().min(1).max(SEARCH_MAX);

// The user's words as a contains-match ILIKE pattern. Backslash, % and _ are escaped
// (backslash is Postgres's default LIKE escape), so they match themselves. "*" is
// dropped: PostgREST (the Supabase backend) reads it as a wildcard and has no escape.
export function containsPattern(q: string): string {
  const escaped = q.replace(/\*/g, "").replace(/[\\%_]/g, (c) => `\\${c}`);
  return `%${escaped}%`;
}

export type HearthSearchResult = Pick<Hearth, "id" | "slug" | "name" | "type" | "status" | "bio" | "metadata" | "created_at">;

// Public Hearths whose name or bio contains q (case-insensitive), newest first, with
// Hearths owned by someone the viewer blocked left out. Each column is its own
// parameterised ilike (never a PostgREST or-string built from user input). A failed read
// throws: an error is not an empty result.
export async function searchHearths(q: string, blocked: ReadonlySet<string>): Promise<HearthSearchResult[]> {
  const pattern = containsPattern(q);
  if (pattern === "%%") return [];
  const db = getServiceClient();
  const read = (col: "name" | "bio") =>
    db
      .from("hearths")
      .select("*")
      .or(PUBLIC_REVIEW_FILTER)
      .ilike(col, pattern)
      .order("created_at", { ascending: false })
      .limit(SEARCH_LIMIT);
  const [byName, byBio] = await Promise.all([read("name"), read("bio")]);
  if (byName.error) throw new Error(`hearth search (name): ${byName.error.message}`);
  if (byBio.error) throw new Error(`hearth search (bio): ${byBio.error.message}`);

  const seen = new Set<string>();
  const merged: Hearth[] = [];
  for (const h of [...((byName.data as Hearth[]) ?? []), ...((byBio.data as Hearth[]) ?? [])]) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    merged.push(h);
  }
  // The query keeps only public review states; the lifecycle rule here also drops a
  // proposed or hidden Hearth, so it never reaches the page even if a backend skips the filter.
  return withoutBlocked(merged.filter(isListedHearth), blocked)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((h) => {
      const p = publicHearth(h);
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        type: p.type,
        status: p.status,
        bio: p.bio,
        metadata: p.metadata,
        created_at: p.created_at,
      };
    });
}
