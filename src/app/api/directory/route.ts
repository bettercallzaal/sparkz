import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims } from "@/lib/session";
import { blockedOwners } from "@/lib/blocks-server";
import { ownersWhoBlocked, privateNoStore, unionSets } from "@/lib/blocked-by-owner";
import { ok, serverError } from "@/lib/http";
import { loadDirectory, type DirectoryItem } from "@/lib/directory";

export const dynamic = "force-dynamic";

export type { DirectoryItem };

// GET /api/directory - every Hearth with its live parameters (counts + integration
// flags) in one call. Public read. Hearths owned by someone the viewer blocked are left
// out (migration 0009). The shaping lives in lib/directory.ts, shared with /explore.
export async function GET(req: NextRequest) {
  try {
    getServiceClient();
    const claims = sessionClaims(req);
    const [blockedByMe, blockedBy] = await Promise.all([blockedOwners(claims), ownersWhoBlocked(claims)]);
    // Owners the viewer blocked, and owners who blocked the viewer (fails closed).
    const items = await loadDirectory(unionSets(blockedByMe, blockedBy));
    return privateNoStore(ok(items));
  } catch (err) {
    return privateNoStore(serverError(err, "directory.GET"));
  }
}
