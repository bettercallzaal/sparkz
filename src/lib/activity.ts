import { maskBacker } from "./sanitize";
import { getProfile } from "./hypersnap";

// How a backer shows in the owner's activity list. Same as the public Hearth page
// (sanitize.ts maskBacker: @handles as given, wallets and other private ids as "a
// supporter", so email and wallet identifiers never show), except a signed-in Farcaster backer, stored as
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

// Zaal, 29 Nov 2026 ("Need this to be usernames asap"): look up each distinct FID's
// username once (Hypersnap node, cached 5 minutes). Missing profiles leave the name unset.
export async function farcasterBackerNames(backerIds: readonly string[]): Promise<Map<number, string>> {
  const fids = [...new Set(backerIds.map(backerFid).filter((f): f is number => f !== null))];
  const names = new Map<number, string>();
  await Promise.all(
    fids.map(async (fid) => {
      const p = await getProfile(fid).catch(() => null);
      if (p?.username) names.set(fid, p.username);
    }),
  );
  return names;
}

export async function activityLabels(backerIds: string[]): Promise<Map<string, string>> {
  const names = await farcasterBackerNames(backerIds);
  return new Map(backerIds.map((id) => [id, labelWithNames(id, names)]));
}
