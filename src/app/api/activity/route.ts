import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, serverError } from "@/lib/http";
import { PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { sessionClaims } from "@/lib/session";
import { blockedOwners } from "@/lib/blocks-server";
import { isBlockedHearth } from "@/lib/moderation";
import { ownersWhoBlocked, privateNoStore, unionSets } from "@/lib/blocked-by-owner";
import { currentHearth } from "@/lib/zao-seed";
import { cachedPublicRead } from "@/lib/public-cache";
import { MEMBER, publicBackers } from "@/lib/public-backers";
import type { Hearth, HearthBacker, MemeReceipt } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export interface ActivityEvent {
  kind: "spark" | "boost" | "receipt";
  slug: string;
  hearth: string;
  label: string;
  at: string;
  actorFid?: number | null;
}

export interface ActivityResponse {
  stats: { sparks: number; backers: number; receipts: number };
  events: ActivityEvent[];
}

// The rows behind the feed, the same for every viewer, so they are shared (lib/public-cache.ts).
// Any failed read throws: the route answers 500, not an empty feed that reads as "nothing
// happened" or a headline of zero receipts.
async function readActivity() {
  const supabase = getServiceClient();
  const { data: hearthRows, error: hearthErr } = await supabase
    .from("hearths")
    .select("id, name, slug, created_at, owner_fid, owner_wallet")
    .or(PUBLIC_REVIEW_FILTER)
    .order("created_at", { ascending: false });
  if (hearthErr) throw hearthErr;
  const [{ data: backerRows, error: backerErr }, { data: receiptRows, error: receiptErr }] = await Promise.all([
    supabase
      .from("hearth_backers")
      .select("hearth_id, backer_id, kind, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("meme_receipts")
      .select("hearth_id, reach, published_at, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (backerErr) throw backerErr;
  if (receiptErr) throw receiptErr;
  const { count: receiptCount, error: countErr } = await supabase
    .from("meme_receipts")
    .select("id", { count: "exact", head: true });
  if (countErr) throw countErr;
  // Names or short wallets, never an email or a raw account id (lib/public-backers.ts).
  const people = Object.fromEntries(await publicBackers(((backerRows as HearthBacker[]) ?? []).map((b) => b.backer_id)));
  return { hearthRows, backerRows, receiptRows, receiptCount, people };
}

// GET /api/activity - a proof-of-life feed: recent sparks, boosts, and receipts
// across public Hearths, plus headline counts. Value, not price - no numbers a
// speculator would trade on. Only approved/unreviewed Hearths are included, and
// backer identities are sanitized.
export async function GET(req: NextRequest) {
  try {
    const claims = sessionClaims(req);
    // Owners the viewer blocked plus owners who blocked the viewer (the latter fails closed).
    const [blockedByMe, blockedBy] = await Promise.all([blockedOwners(claims), ownersWhoBlocked(claims)]);
    const blocked = unionSets(blockedByMe, blockedBy);

    const { hearthRows, backerRows, receiptRows, receiptCount, people } = await cachedPublicRead("activity", readActivity);
    // Hearths owned by someone the viewer blocked are left out (migration 0009).
    const hearths = (
      (hearthRows as Pick<Hearth, "id" | "name" | "slug" | "created_at" | "owner_fid" | "owner_wallet">[]) ?? []
    ).filter((c) => !isBlockedHearth(c, blocked)).map(currentHearth);
    const byId = new Map(hearths.map((c) => [c.id, c]));
    const publicIds = new Set(hearths.map((c) => c.id));

    const events: ActivityEvent[] = [];

    for (const b of (backerRows as HearthBacker[]) ?? []) {
      const c = byId.get(b.hearth_id);
      if (!c) continue; // not public
      events.push({
        kind: "boost",
        slug: c.slug,
        hearth: c.name,
        label: `${people[b.backer_id]?.label ?? MEMBER} backed ${c.name}`,
        at: b.created_at,
      });
    }

    for (const r of (receiptRows as MemeReceipt[]) ?? []) {
      const c = byId.get(r.hearth_id);
      if (!c) continue;
      const reach = r.reach && r.reach > 0 ? ` (reach ${r.reach})` : "";
      events.push({
        kind: "receipt",
        slug: c.slug,
        hearth: c.name,
        label: `${c.name} published a Meme Receipt${reach}`,
        at: r.published_at ?? r.created_at,
      });
    }

    for (const c of hearths.slice(0, 6)) {
      events.push({
        kind: "spark",
        slug: c.slug,
        hearth: c.name,
        label: `${c.name} sparked`,
        at: c.created_at,
        actorFid: c.owner_fid,
      });
    }

    events.sort((a, b) => b.at.localeCompare(a.at));

    // Distinct public backers for the headline count.
    const backerIds = new Set(
      ((backerRows as HearthBacker[]) ?? [])
        .filter((b) => publicIds.has(b.hearth_id))
        .map((b) => b.backer_id),
    );

    const res: ActivityResponse = {
      stats: {
        sparks: hearths.length,
        backers: backerIds.size,
        receipts: receiptCount ?? 0,
      },
      events: events.slice(0, 8),
    };
    return privateNoStore(ok(res));
  } catch (err) {
    return privateNoStore(serverError(err, "activity.GET"));
  }
}
