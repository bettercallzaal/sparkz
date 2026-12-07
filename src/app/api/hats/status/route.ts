import type { NextRequest } from "next/server";
import type { Address } from "viem";
import { isAddress } from "viem";
import { badRequest, ok, serverError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { hatSupply, hatsClaimable, hatsConfig, hearthHatConfig, isWearer, prettyHatId } from "@/lib/hats";
import { getServiceClient } from "@/lib/supabase/server";

// GET /api/hats/status[?address=0x...][&hearth=<slug>] - is the first free hat switched on, how many are
// out, and does this wallet (the query address, else the signed-in one) wear it. Public
// reads only; everything here is already visible on chain. The browser claims the hat itself
// (claimHat on the claims module, from the member's own wallet), so it gets the hat id and
// module address here. No server key, no server mint. With hearth=<slug> it answers for that
// Hearth's own hat (metadata.hat, set by an operator) instead of the ZAO Member hat.
export async function GET(req: NextRequest) {
  try {
    const slug = req.nextUrl.searchParams.get("hearth");
    if (slug !== null && !/^[a-z0-9-]{1,64}$/.test(slug)) return badRequest("Not a Hearth.");
    let cfg = hatsConfig();
    if (slug !== null) {
      const { data, error } = await getServiceClient().from("hearths").select("metadata").eq("slug", slug).maybeSingle();
      if (error) throw error;
      cfg = hearthHatConfig((data?.metadata as Record<string, unknown> | undefined) ?? null);
    }
    if (!cfg) return ok({ configured: false, canMint: false, hat: null, hatId: null, claimsHatter: null, supply: null, address: null, worn: false });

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
    return ok({ configured: true, canMint, hat: prettyHatId(cfg.hatId), hatId: cfg.hatId.toString(), claimsHatter: cfg.claimsHatter, supply, address, worn });
  } catch (err) {
    return serverError(err, "hats.status.GET");
  }
}
