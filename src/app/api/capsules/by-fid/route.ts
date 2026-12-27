import type { NextRequest } from "next/server";
import { currentHearth } from "@/lib/zao-seed";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, badRequest, serverError } from "@/lib/http";
import { publicHearth, PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import type { Hearth } from "@/lib/supabase/types";
import { sessionClaims } from "@/lib/session";
import { canViewHearth } from "@/lib/hearth-visibility";
import { ownersWhoBlocked, privateNoStore } from "@/lib/blocked-by-owner";
import { withoutBlocked } from "@/lib/moderation";
import { hearthLogo } from "@/lib/hearth-logo";

export const dynamic = "force-dynamic";

// GET /api/capsules/by-fid?fid=123 - Hearths owned by a Farcaster fid, for the
// creator hub's "your sparks" list. Approved Hearths are public; pending Hearths
// are returned only when the caller's verified session belongs to that fid. PII
// is stripped from every result.
export async function GET(req: NextRequest) {
  try {
    const fidParam = req.nextUrl.searchParams.get("fid");
    const fid = fidParam ? Number(fidParam) : NaN;
    if (!Number.isInteger(fid) || fid <= 0) return badRequest("valid fid required");

    const viewer = sessionClaims(req);
    const supabase = getServiceClient();
    // Owners who blocked the viewer are hidden from them, like a missing Hearth (fails closed).
    const blockedBy = await ownersWhoBlocked(viewer);
    let query = supabase
      .from("hearths")
      .select("id, slug, name, type, status, bio, metadata, owner_fid, owner_wallet, created_at")
      .eq("owner_fid", fid)
      .order("created_at", { ascending: false });
    if (viewer?.fid !== fid) query = query.or(PUBLIC_REVIEW_FILTER);
    const { data, error } = await query;
    if (error) throw error;

    const hearths = withoutBlocked(
      ((data as Hearth[]) ?? []).filter((hearth) => canViewHearth(hearth.metadata, hearth.owner_fid, viewer, false)),
      blockedBy,
    );

    // Per-Hearth counts for the "Mine" home cards: boosts, and distinct backers of any
    // kind. Counts only, no backer identities leave the server.
    const ids = hearths.map((h) => h.id);
    const boosts = new Map<string, number>();
    const backers = new Map<string, Set<string>>();
    if (ids.length > 0) {
      const { data: rowsB, error: errB } = await supabase
        .from("hearth_backers")
        .select("hearth_id, backer_id, kind")
        .in("hearth_id", ids);
      if (errB) throw errB;
      for (const b of (rowsB as { hearth_id: string; backer_id: string; kind: string }[]) ?? []) {
        if (b.kind === "boost") boosts.set(b.hearth_id, (boosts.get(b.hearth_id) ?? 0) + 1);
        if (!backers.has(b.hearth_id)) backers.set(b.hearth_id, new Set());
        backers.get(b.hearth_id)!.add(b.backer_id);
      }
    }

    const rows = hearths.map((c) => {
      const cleaned = publicHearth(currentHearth(c));
      const review = (cleaned.metadata as { review?: string })?.review ?? null;
      return {
        slug: cleaned.slug,
        name: cleaned.name,
        type: cleaned.type,
        status: cleaned.status,
        bio: cleaned.bio,
        image: hearthLogo(cleaned), // the public picture, already on the Hearth's own page
        review, // 'pending' | 'approved' | null so the UI can badge unlisted ones
        boosts: boosts.get(c.id) ?? 0,
        backers: backers.get(c.id)?.size ?? 0,
      };
    });
    return privateNoStore(ok(rows));
  } catch (err) {
    return privateNoStore(serverError(err, "hearths.by-fid.GET"));
  }
}
