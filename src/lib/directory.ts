import { getServiceClient } from "@/lib/supabase/server";
import { isBlockedHearth } from "@/lib/moderation";
import { PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import type { Hearth, HearthBacker, MemeReceipt } from "@/lib/supabase/types";
import { hearthConnections } from "@/lib/hearth-connections";
import { readMedia } from "@/lib/embeds/stored";
import { songchainnHearthSlug } from "@/lib/partner-songchainn";
import { hearthLogo } from "@/lib/hearth-logo";

export interface DirectoryItem {
  id: string;
  slug: string;
  name: string;
  type: string;
  status: string;
  bio: string | null;
  /** The picture its page shows (hearthLogo); null draws the initial. */
  image: string | null;
  backers: number;
  boosts: number;
  emails: number;
  receipts: number;
  empire: boolean;
  token: boolean;
  agent: boolean;
  /** Has at least one playable track or video on its page (Listen, desk #245). */
  music: boolean;
  farcaster: string | null;
  stars: number | null;
  contributors: number | null;
  newThisWeek: number; // backers + receipts added in the last 7 days (momentum)
  connections: { id: string; label: string }[]; // which integrations this Spark is wired to
  created_at: string;
  /** Hearths under this one that Explore does not list on their own. */
  inside: number;
}

type BackerRow = Pick<HearthBacker, "hearth_id" | "kind" | "backer_id" | "created_at">;
type ReceiptRow = Pick<MemeReceipt, "hearth_id" | "created_at">;

// Pure shaping step shared by GET /api/directory and the server-rendered /explore page.
// `hearths` must already be the public set (PUBLIC_REVIEW_FILTER); owners in `blocked`
// are dropped here.
//
// A Hearth that sits under a parent (parent_hearth_id, migration 0020) is listed on its
// parent's page (hearth-family.ts), not here, so Explore shows SONGCHAINN once instead of
// every artist beside it (Zaal, 9 Dec). Only while that parent is itself listed: a child
// whose parent is pending, blocked or gone stays on Explore rather than vanishing.
export function buildDirectory(
  hearths: Hearth[],
  b: BackerRow[],
  r: ReceiptRow[],
  blocked: ReadonlySet<string>,
  now: number = Date.now(),
): DirectoryItem[] {
  const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  const listed = hearths.filter((c) => !isBlockedHearth(c, blocked));
  const listedIds = new Set(listed.map((c) => c.id));
  const visible = listed.filter((c) => !(c.parent_hearth_id && listedIds.has(c.parent_hearth_id)));
  const inside = countInside(listed, new Set(visible.map((c) => c.id)));
  return visible.map((c) => {
      const mine = b.filter((x) => x.hearth_id === c.id);
      const econ = (c.economic_config ?? {}) as Record<string, unknown>;
      const meta = (c.metadata ?? {}) as Record<string, unknown>;
      const fc = meta.farcaster as
        | { fid?: number | null; username?: string | null; channel?: string | null }
        | undefined;
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        type: c.type,
        status: c.status,
        bio: c.bio,
        image: hearthLogo(c),
        backers: mine.length,
        boosts: mine.filter((x) => x.kind === "boost").length,
        emails: new Set(mine.filter((x) => x.backer_id.includes("@")).map((x) => x.backer_id))
          .size,
        receipts: r.filter((x) => x.hearth_id === c.id).length,
        newThisWeek:
          mine.filter((x) => x.created_at >= weekAgo).length +
          r.filter((x) => x.hearth_id === c.id && x.created_at >= weekAgo).length,
        empire: Boolean(econ.empire_address || econ.empire_id || econ.empire),
        token: Boolean(econ.token_address),
        agent: Boolean(econ.agent),
        // SONGCHAINN's songs are read live from its feed, never stored in metadata.media.
        music: c.slug === songchainnHearthSlug() || readMedia(meta).some((m) => m.kind === "player"),
        connections: hearthConnections(c),
        farcaster: fc
          ? fc.channel
            ? `/${fc.channel}`
            : fc.username
              ? `@${fc.username}`
              : fc.fid
                ? `fid ${fc.fid}`
                : null
          : null,
        stars: typeof meta.stars === "number" ? meta.stars : null,
        contributors: Array.isArray(meta.contributors) ? meta.contributors.length : null,
        created_at: c.created_at,
        inside: inside.get(c.id) ?? 0,
      };
  });
}

// How many Hearths Explore leaves out because they sit under each one it lists, at any
// depth, so the page can say where the rest of the home page's Hearth count is.
function countInside(listed: Hearth[], visibleIds: ReadonlySet<string>): Map<string, number> {
  const parentOf = new Map(listed.map((c) => [c.id, c.parent_hearth_id ?? null]));
  const counts = new Map<string, number>();
  for (const c of listed) {
    if (visibleIds.has(c.id)) continue;
    let top = parentOf.get(c.id) ?? null;
    // The step limit stops a loop of parents from running forever.
    for (let step = 0; top && !visibleIds.has(top) && step < listed.length; step++) top = parentOf.get(top) ?? null;
    if (top && visibleIds.has(top)) counts.set(top, (counts.get(top) ?? 0) + 1);
  }
  return counts;
}

// Reads the public Hearths with their backers and receipts. Throws on a failed read;
// the caller decides how to show that.
export async function loadDirectory(
  blocked: ReadonlySet<string>,
  supabase: Pick<ReturnType<typeof getServiceClient>, "from"> = getServiceClient(),
): Promise<DirectoryItem[]> {
  const [{ data: hearths }, { data: backers }, { data: receipts }] = await Promise.all([
    supabase.from("hearths").select("*").or(PUBLIC_REVIEW_FILTER).order("created_at", { ascending: false }),
    supabase.from("hearth_backers").select("hearth_id, kind, backer_id, created_at"),
    supabase.from("meme_receipts").select("hearth_id, created_at"),
  ]);
  return buildDirectory((hearths as Hearth[]) ?? [], (backers as BackerRow[]) ?? [], (receipts as ReceiptRow[]) ?? [], blocked);
}
