// A Hearth's community fund on Breadchain's crowdstake.fun (ZAOresearch doc 2793,
// Zaal 16 Dec 2026: "find way to add to sparkz"). The Hearth owner opens the fund
// from their own wallet on crowdstake.fun and pastes its link under Links; Sparkz
// only links to it. No key of ours, nothing inside the creator coin.
//
// Only a crowdstake.fun fund link is accepted: https, host crowdstake.fun exactly,
// path /app, and ?i= a 0x contract address. Anything else is refused on save, so
// the "Fund" button can never point somewhere else.

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function isCrowdstakeFundUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.hostname !== "crowdstake.fun" || u.username || u.password || u.port) return false;
  if (u.pathname !== "/app" && u.pathname !== "/app/") return false;
  return ADDRESS.test(u.searchParams.get("i") ?? "");
}

/** Shown next to the Fund button: what the fund is, and the risk, in plain words. */
export const FUND_NOTE =
  "Deposit into this Hearth's fund and take it back any time. Only the interest pays for the Hearth's goals. Deposits sit in a Morpho vault on crowdstake.fun, so if that vault fails, deposits can be lost.";
