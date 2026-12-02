import { hearthVisibility, type LifecycleRow } from "@/lib/hearth-lifecycle";
import type { SessionClaims } from "@/lib/session";
import { ownsHearth } from "@/lib/can-manage";

// May this viewer open the Hearth page. The state rules live in hearth-lifecycle.
export function canViewHearth(
  row: LifecycleRow,
  ownerFid: number | null,
  viewer: SessionClaims | null,
  admin: boolean,
  ownerWallet: string | null = null,
): boolean {
  return hearthVisibility(row, { manager: admin || ownsHearth(viewer, ownerFid, ownerWallet) }).page;
}
