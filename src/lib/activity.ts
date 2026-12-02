import { maskBacker } from "./sanitize";
import { personLabels } from "./profile-privacy-server";

// How a backer shows in the owner's activity list when nothing else is known. Same as
// the public Hearth page (sanitize.ts maskBacker: @handles as given, wallets hidden,
// anything else "a supporter", so emails never show), except a signed-in Farcaster backer, stored as
// "fid:<n>" from the verified session, shows as that FID. The username the client sent
// with a boost is an unverified hint, so it is not used here.
export function activityLabel(backerId: string): string {
  const m = /^fid:(\d+)$/.exec(backerId);
  if (m) return `Farcaster fid ${m[1]}`;
  return maskBacker(backerId);
}

// The verified FID in a backer id, or null.
export function backerFid(backerId: string): number | null {
  const m = /^fid:(\d+)$/.exec(backerId);
  const fid = m ? Number(m[1]) : NaN;
  return Number.isSafeInteger(fid) && fid > 0 ? fid : null;
}

// Pure: the label for one backer once usernames are known. A Farcaster backer shows as
// @username (read from the Farcaster record for its verified FID, never from the client),
// falling back to its FID when the name can't be read.
export function labelWithNames(backerId: string, names: ReadonlyMap<number, string>): string {
  const fid = backerFid(backerId);
  const name = fid !== null ? names.get(fid) : undefined;
  return name ? `@${name}` : activityLabel(backerId);
}

// Zaal, 29 Nov 2026 ("Need this to be usernames asap"): a Farcaster backer shows as its
// @username (Hypersnap node, cached 5 minutes). ORD-1176: a person's nickname comes first
// when this viewer may see it, and a wallet shows only when its owner made it visible to
// this viewer (lib/profile-privacy-server.ts personLabels). A node that is down only means
// the FID shows instead.
export async function activityLabels(backerIds: string[], viewer: string | null): Promise<Map<string, string>> {
  return personLabels(viewer, backerIds);
}
