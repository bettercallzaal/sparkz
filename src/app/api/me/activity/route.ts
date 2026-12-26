import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, serverError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { viewerIds } from "@/lib/profile-privacy-server";
import { activityLabels } from "@/lib/activity";

export const dynamic = "force-dynamic";

const LIMIT = 30;

// GET /api/me/activity - the newest backings and boosts on the Hearths the signed-in
// person owns, newest first, for the "New on your Hearths" list on Home. Pattern credit:
// Kickstarter's backings dashboard and Patreon's activity feed (in-app notifications,
// the gap in ZAOresearch doc 2485's client matrix).
//
// Only ever the caller's own Hearths: the owner identity comes from the verified session
// cookie, never from the request. Backer identities are shown the same way the public Hearth
// page shows them, with one addition for the owner: a Farcaster backer appears as the
// @username on its verified FID's record (lib/activity.ts). Emails and IP hashes never leave the server.
export async function GET(req: NextRequest) {
  try {
    const claims = sessionClaims(req);
    if (!claims) {
      return NextResponse.json({ ok: false, error: "Sign in to see your activity" }, { status: 401 });
    }

    // Account-only sessions have no Hearth ownership key. They are signed in, but own no
    // Hearths that this route can list until a FID or wallet is linked.
    if (!claims.fid && !claims.address) return ok([]);

    const supabase = getServiceClient();
    let hearthQuery = supabase
      .from("hearths")
      .select("id, slug, name");
    hearthQuery = claims.fid
      ? hearthQuery.eq("owner_fid", claims.fid)
      : hearthQuery.eq("owner_wallet", claims.address);
    const { data: hearths, error: hErr } = await hearthQuery;
    if (hErr) throw hErr;

    const list = (hearths as { id: string; slug: string; name: string }[]) ?? [];
    if (list.length === 0) return ok([]);
    const byId = new Map(list.map((h) => [h.id, h]));

    const { data: rows, error: bErr } = await supabase
      .from("hearth_backers")
      .select("id, hearth_id, backer_id, kind, created_at")
      .in("hearth_id", list.map((h) => h.id))
      .order("created_at", { ascending: false })
      .limit(LIMIT);
    if (bErr) throw bErr;

    const typed = (rows as { id: string; hearth_id: string; backer_id: string; kind: string; created_at: string }[]) ?? [];
    const labels = await activityLabels(typed.map((r) => r.backer_id), await viewerIds(sessionClaims(req)));
    const items = typed
      .map((r) => {
        const h = byId.get(r.hearth_id);
        if (!h) return null;
        return {
          id: r.id,
          hearth: { slug: h.slug, name: h.name },
          kind: r.kind,
          who: labels.get(r.backer_id) ?? "a supporter",
          at: r.created_at,
        };
      })
      .filter((x) => x !== null);

    return ok(items);
  } catch (err) {
    return serverError(err, "me.activity.GET");
  }
}
