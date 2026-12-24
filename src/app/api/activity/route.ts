import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, serverError } from "@/lib/http";
import { PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { sessionClaims } from "@/lib/session";
import { blockedOwners } from "@/lib/blocks-server";
import { isBlockedHearth } from "@/lib/moderation";
import { ownersWhoBlocked, privateNoStore, unionSets } from "@/lib/blocked-by-owner";
import { publicBackerLabels } from "@/lib/public-backers";
import { viewerIds } from "@/lib/profile-privacy-server";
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


// GET /api/activity - a proof-of-life feed: recent sparks, boosts, and receipts
// across public Hearths, plus headline counts. Value, not price - no numbers a
// speculator would trade on. Only approved/unreviewed Hearths are included, and
// backer identities are sanitized.
export async function GET(req: NextRequest) {
  try {
    const supabase = getServiceClient();
    const claims = sessionClaims(req);
    // Owners the viewer blocked plus owners who blocked the viewer (the latter fails closed).
    const [blockedByMe, blockedBy] = await Promise.all([blockedOwners(claims), ownersWhoBlocked(claims)]);
    const blocked = unionSets(blockedByMe, blockedBy);

    const { data: hearthRows, error: hearthErr } = await supabase
      .from("hearths")
      .select("id, name, slug, created_at, owner_fid, owner_wallet")
      .or(PUBLIC_REVIEW_FILTER)
      .order("created_at", { ascending: false });
    // A database failure answers 500, not an empty feed that reads as "nothing happened".
    if (hearthErr) throw hearthErr;
    // Hearths owned by someone the viewer blocked are left out (migration 0009).
    const hearths = (
      (hearthRows as Pick<Hearth, "id" | "name" | "slug" | "created_at" | "owner_fid" | "owner_wallet">[]) ?? []
    ).filter((c) => !isBlockedHearth(c, blocked));
    const byId = new Map(hearths.map((c) => [c.id, c]));
    const publicIds = new Set(hearths.map((c) => c.id));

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

    const events: ActivityEvent[] = [];

    // ORD-1710: a backer shows by Farcaster name by default, a private backer as "user #N",
    // and a wallet, email or FID never shows (lib/public-backers.ts).
    const publicBackers = ((backerRows as HearthBacker[]) ?? []).filter((b) => byId.has(b.hearth_id));
    const backerLabels = await publicBackerLabels(
      publicBackers.map((b) => b.backer_id),
      await viewerIds(claims),
    );
    for (const b of (backerRows as HearthBacker[]) ?? []) {
      const c = byId.get(b.hearth_id);
      if (!c) continue; // not public
      events.push({
        kind: "boost",
        slug: c.slug,
        hearth: c.name,
        label: `${backerLabels.get(b.backer_id) ?? "a supporter"} backed ${c.name}`,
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

    const { count: receiptCount, error: countErr } = await supabase
      .from("meme_receipts")
      .select("id", { count: "exact", head: true });
    // A failed count answers 500, not a headline of zero receipts.
    if (countErr) throw countErr;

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
