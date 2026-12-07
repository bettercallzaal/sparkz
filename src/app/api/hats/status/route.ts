import type { NextRequest } from "next/server";
import type { Address } from "viem";
import { isAddress } from "viem";
import { badRequest, ok, serverError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { hatSupply, hatsClaimable, hatsConfig, hearthHatConfig, isWearer, prettyHatId } from "@/lib/hats";
import { getServiceClient } from "@/lib/supabase/server";
import { boosterIds } from "@/lib/boost-state";

// GET /api/hats/status[?address=0x...][&hearth=<slug>] - is the first free hat switched on, how many are
// out, and does this wallet (the query address, else the signed-in one) wear it. Public
// reads only; everything here is already visible on chain. The browser claims the hat itself
// (claimHat on the claims module, from the member's own wallet), so it gets the hat id and
// module address here. No server key, no server mint. With hearth=<slug> it answers for that
// Hearth's own hat (metadata.hat, set by an operator) instead of the ZAO Member hat.
//
// A Hearth's hat follows a boost ("boost a Hearth, claim its hat"). Until the signed-in
// viewer has boosted that Hearth, boosted is false and canMint is false, so the page shows
// "Boost first". claimsHatter is returned to everyone: the hat is free to claim on chain by
// design (ORD-1703), so the boost is the order Sparkz shows, not a lock. See the note above
// the response for how to make a hat boosters-only.
export async function GET(req: NextRequest) {
  try {
    const slug = req.nextUrl.searchParams.get("hearth");
    if (slug !== null && !/^[a-z0-9-]{1,64}$/.test(slug)) return badRequest("Not a Hearth.");
    let cfg = hatsConfig();
    let boosted = true; // the ZAO Member hat needs no boost
    if (slug !== null) {
      const db = getServiceClient();
      const { data, error } = await db.from("hearths").select("id, metadata").eq("slug", slug).maybeSingle();
      if (error) throw error;
      cfg = hearthHatConfig((data?.metadata as Record<string, unknown> | undefined) ?? null);
      const ids = boosterIds(sessionClaims(req));
      boosted = false;
      if (cfg && data?.id && ids.length > 0) {
        const { data: rows, error: boostErr } = await db
          .from("hearth_backers")
          .select("id")
          .eq("hearth_id", data.id)
          .in("backer_id", ids)
          .eq("kind", "boost")
          .limit(1);
        if (boostErr) throw boostErr;
        boosted = Array.isArray(rows) && rows.length > 0;
      }
    }
    if (!cfg) return ok({ configured: false, canMint: false, hat: null, hatId: null, claimsHatter: null, supply: null, address: null, worn: false, boosted: false });

    const query = req.nextUrl.searchParams.get("address");
    if (query && !isAddress(query)) return badRequest("Not an address.");
    const address = (query ?? sessionClaims(req)?.address ?? null) as Address | null;

    // Order matters: supply, then claimable (can this hat be minted now), then wearer
    // (does this address already wear it). These two were once swapped, which disabled the
    // mint button for everyone who did not yet wear the hat. Chain errors are logged and
    // read as closed / not worn.
    const [supply, canMint, worn] = await Promise.all([
      hatSupply(cfg).catch((e) => { console.error("[sparkz:hats.status] hatSupply:", e); return null; }),
      hatsClaimable(cfg).catch((e) => { console.error("[sparkz:hats.status] hatsClaimable:", e); return false; }),
      address
        ? isWearer(address, cfg).catch((e) => { console.error("[sparkz:hats.status] isWearer:", e); return false; })
        : Promise.resolve(false),
    ]);
    // A Hearth's member hat is free to claim on chain (ORD-1703: "sign in, boost the
    // Hearth (free), claim that Hearth's hat"; each member hat is set "Free to claim" on
    // zao-hats). The boost is the order Sparkz walks people through, not a lock: boosting
    // is free, and the claims contract is public, so any wallet can claim directly. That
    // is a choice, not a gap. canMint follows the boost so the button reads "Boost first";
    // the claims address is returned to everyone because hiding it protects nothing. To
    // make a hat boosters-only, set its eligibility to an allowlist the Hearth owner keeps.
    return ok({
      configured: true,
      canMint: canMint && boosted,
      hat: prettyHatId(cfg.hatId),
      hatId: cfg.hatId.toString(),
      claimsHatter: cfg.claimsHatter,
      supply,
      address,
      worn,
      boosted,
    });
  } catch (err) {
    return serverError(err, "hats.status.GET");
  }
}
