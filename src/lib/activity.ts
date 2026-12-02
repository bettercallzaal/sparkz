import { maskBacker } from "./sanitize";
import { getServiceClient } from "./supabase/server";
import { personLabels } from "./profile-privacy-server";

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
// linked: FIDs found for account and wallet backers through their linked Farcaster
// sign-in (linkedFids), so they show the same way a Farcaster backer does.
export function labelWithNames(
  backerId: string,
  names: ReadonlyMap<number, string>,
  linked: ReadonlyMap<string, number> = new Map(),
): string {
  const fid = backerFid(backerId) ?? linked.get(backerId) ?? null;
  const name = fid !== null ? names.get(fid) : undefined;
  if (name) return `@${name}`;
  if (fid !== null) return `Farcaster fid ${fid}`;
  return activityLabel(backerId);
}

const ACCT = /^acct:([0-9a-f-]{36})$/i;
const WALLET = /^0x[0-9a-f]{40}$/;

// Sparkz week focus 4 (real backer names through ZID, which wraps the Farcaster FID): a
// backer who boosted as a sign-in account ("acct:<id>") or a wallet, and has linked a
// Farcaster sign-in to that account (migration 0011), resolves to that verified FID. Only
// the account tables are read, never anything the client sent. A read that fails leaves
// those backers as they were.
export async function linkedFids(backerIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const accountOf = new Map<string, string>(); // backer id -> account id
  for (const id of backerIds) {
    const m = ACCT.exec(id);
    if (m) accountOf.set(id, m[1].toLowerCase());
  }
  const wallets = [...new Set(backerIds.filter((id) => WALLET.test(id)))];
  if (accountOf.size === 0 && wallets.length === 0) return out;
  try {
    const db = getServiceClient();
    if (wallets.length > 0) {
      const { data, error } = await db
        .from("account_identities")
        .select("account_id, subject")
        .eq("provider", "wallet")
        .in("subject", wallets);
      if (error) throw error;
      for (const r of (data as { account_id: string; subject: string }[] | null) ?? []) accountOf.set(r.subject, r.account_id);
    }
    const accounts = [...new Set(accountOf.values())];
    if (accounts.length === 0) return out;
    const { data, error } = await db
      .from("account_identities")
      .select("account_id, subject")
      .eq("provider", "farcaster")
      .in("account_id", accounts);
    if (error) throw error;
    const fidOf = new Map<string, number>();
    for (const r of (data as { account_id: string; subject: string }[] | null) ?? []) {
      const fid = Number(r.subject);
      if (Number.isSafeInteger(fid) && fid > 0) fidOf.set(r.account_id, fid);
    }
    for (const [backer, account] of accountOf) {
      const fid = fidOf.get(account);
      if (fid) out.set(backer, fid);
    }
  } catch (err) {
    console.warn("activity.linkedFids: lookup failed, backers keep their default label", err);
  }
  return out;
}

// Zaal, 29 Nov 2026 ("Need this to be usernames asap"): a Farcaster backer shows as its
// @username (Hypersnap node, cached 5 minutes). ORD-1176: a person's nickname comes first
// when this viewer may see it, and a wallet shows only when its owner made it visible to
// this viewer (lib/profile-privacy-server.ts personLabels). Sparkz week focus 4: an account
// or wallet backer with a linked Farcaster sign-in (linkedFids) shows as that @username, but
// privacy wins: only when that backer's profile and wallet settings let this viewer see
// them, else "a supporter". A node that is down only means the FID shows instead.
export async function activityLabels(backerIds: string[], viewer: string | null): Promise<Map<string, string>> {
  const linked = await linkedFids(backerIds);
  return personLabels(viewer, backerIds, linked);
}
