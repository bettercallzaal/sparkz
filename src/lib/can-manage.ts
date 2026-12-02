// Who owns a Hearth, and who may see its Manage page: its owner or an admin. The same
// rule the server enforces in requireHearthOwner (lib/auth.ts); the page copy only decides
// what it shows, so a visitor who types /c/<slug>/settings no longer sees forms they cannot
// save (Zaal, 14 Nov 2026: "why can anyone edit a hearth"). Pure, so it is unit-tested.
//
// A Hearth is owned by a Farcaster FID (hearths.owner_fid) OR a wallet
// (hearths.owner_wallet). A wallet owner signs in with Sign-In with Ethereum, or with a
// Sparkz account that linked that wallet; either way the session carries the verified,
// lowercased address. Running a Hearth needs no Farcaster.

export interface OwnerViewer {
  fid: number | null;
  /** The session's verified wallet address, any case. */
  address?: string | null;
}

/** True when this viewer's FID or wallet owns the Hearth. Never true for an ownerless Hearth. */
export function ownsHearth(
  viewer: OwnerViewer | null | undefined,
  ownerFid: number | string | null | undefined,
  ownerWallet?: string | null,
): boolean {
  if (!viewer) return false;
  // owner_fid is bigint in Postgres and can arrive as a string; compare as numbers.
  if (viewer.fid != null && ownerFid != null && Number(ownerFid) === viewer.fid) return true;
  const address = viewer.address?.toLowerCase();
  return Boolean(address && ownerWallet && ownerWallet.toLowerCase() === address);
}

export function canManageHearth(
  viewer: OwnerViewer & { admin: boolean },
  ownerFid: number | null,
  ownerWallet?: string | null,
): boolean {
  if (viewer.admin) return true;
  return ownsHearth(viewer, ownerFid, ownerWallet);
}
