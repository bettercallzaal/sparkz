import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";

/** Owners whose Hearths this visitor must not see, blocked in either direction. */
export async function viewerHidden(): Promise<Set<string>> {
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  return new Set(unionSets(blockedByMe, blockedBy));
}
