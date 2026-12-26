import type { NextRequest } from "next/server";
import { sessionClaims } from "@/lib/session";
import { blockedOwners } from "@/lib/blocks-server";
import { ownersWhoBlocked, privateNoStore, unionSets } from "@/lib/blocked-by-owner";
import { ok, serverError } from "@/lib/http";
import { loadEverySong, loadListen } from "@/lib/listen";
import { mixArtists } from "@/lib/play-queue";

export const dynamic = "force-dynamic";

// GET /api/listen - the songs of every artist with an open Hearth, one from each artist in
// turn. The player keeps going through these until somebody stops it (usePlayQueue.ts). Same
// visibility as Listen: owners blocked in either direction are left out.
// GET /api/listen?all=1 - every song by artist, not just the ones the rows show, for the search.
export async function GET(req: NextRequest) {
  try {
    const claims = sessionClaims(req);
    const [blockedByMe, blockedBy] = await Promise.all([blockedOwners(claims), ownersWhoBlocked(claims)]);
    const hidden = unionSets(blockedByMe, blockedBy);
    if (req.nextUrl.searchParams.get("all") === "1") {
      const artists = await loadEverySong(hidden);
      if (!artists) throw new Error("no song feed could be read");
      return privateNoStore(ok(artists));
    }
    const listen = await loadListen(hidden);
    return privateNoStore(ok(mixArtists((listen?.artists ?? []).map((a) => a.songs))));
  } catch (err) {
    return privateNoStore(serverError(err, "listen.GET"));
  }
}
