import { maskBacker } from "./sanitize";

// The label for one backer in the owner's activity list when it is shown alone. The owner
// views use activityLabels below, which gives the same label as the public Hearth page.
// A signed-in Farcaster backer ("fid:<n>") still reads as its FID here (kept for the
// fallback in labelWithNames), so use activityLabels for any list shown to a viewer.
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

// The label each backer shows in the owner's views ("New on your Hearths", the owner
// Backers list). It is the same label the public Hearth page's Backers tab shows
// (maskBacker): a Farcaster backer is "a supporter", never its username, because the
// username is not public on this Hearth and no per-person visibility setting exists on
// main yet. Privacy wins on conflict: the owner views must not show a name the public page
// hides. Usernames come back only through the visibility rules in ORD-1176 (PR #497).
// Zaal's 29 Nov 2026 request for usernames in the owner views is paused until that lands.
export async function activityLabels(backerIds: string[]): Promise<Map<string, string>> {
  return new Map(backerIds.map((id) => [id, maskBacker(id)]));
}
