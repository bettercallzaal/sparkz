import { type NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { requireHearthOwner } from "@/lib/auth";
import { ok, badRequest, serverError, zodError, tooManyRequests, forbidCrossSite } from "@/lib/http";
import { albumSlug, fileInAlbum } from "@/lib/poidh/album";

// POST /api/hearth-bounties/album - ask poidh to file a bounty in an album, right after it
// was posted and linked. Body { hearth_id, tx_hash, album }. Owner-or-operator only, and
// only for a bounty ALREADY linked to that Hearth: POST /api/hearth-bounties has by then
// re-read the receipt and checked the wallet, so this route trusts the saved row, never
// the browser, for which bounty it is. It saves nothing in Sparkz. One attempt per call:
// the form asks again while poidh is still indexing (lib/poidh/album.ts explains the
// 5 minute window). A "no" from poidh is an answer (200 with the state), not an error.
const body = z.object({
  hearth_id: z.string().uuid(),
  tx_hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  album: albumSlug,
});

// The form asks every few seconds for up to 4 minutes; this stops a loop past that.
const recent = new Map<string, number[]>();
function throttled(key: string): boolean {
  const now = Date.now();
  for (const [k, ts] of recent) if (ts.every((t) => now - t >= 60_000)) recent.delete(k);
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 60_000);
  hits.push(now);
  recent.set(key, hits);
  return hits.length > 40;
}

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const { hearth_id, tx_hash, album } = parsed.data;

    const denied = await requireHearthOwner(req, hearth_id);
    if (denied) return denied;
    if (throttled(hearth_id)) return tooManyRequests("Slow down and try again in a minute.");

    const { data, error } = await getServiceClient()
      .from("hearth_bounties")
      .select("bounty_id, hearth_id")
      .eq("tx_hash", tx_hash.toLowerCase())
      .limit(1);
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : null;
    if (!row || row.hearth_id !== hearth_id) return badRequest("That bounty is not linked to this Hearth.");

    return ok({ state: await fileInAlbum(String(row.bounty_id), album) });
  } catch (err) {
    return serverError(err, "hearth-bounties.album.POST");
  }
}
