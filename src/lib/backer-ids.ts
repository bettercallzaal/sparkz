import { getServiceClient } from "./supabase/server";

// ORD-1710: one person can back under several ids ("fid:<n>", a wallet, "acct:<id>").
// The sign-ins linked to one Sparkz account (migration 0011) are one person, so the private
// backer setting, its number and account deletion all work on the whole set.

// Small enough that the identity read for one batch of accounts stays under PostgREST's
// 1000 row cap, where a longer answer would be cut off silently.
const BATCH = 100;
const FID = /^fid:([1-9]\d*)$/;
const WALLET = /^0x[0-9a-f]{40}$/i;
const ACCT = /^acct:([0-9a-f-]{36})$/i;

type Identity = { account_id: string; provider: string; subject: string };

async function identities(column: "subject" | "account_id", providers: string[], values: string[]): Promise<Identity[]> {
  const out: Identity[] = [];
  for (let i = 0; i < values.length; i += BATCH) {
    const { data, error } = await getServiceClient()
      .from("account_identities")
      .select("account_id, provider, subject")
      .in("provider", providers)
      .in(column, values.slice(i, i + BATCH));
    if (error) throw error;
    out.push(...((data as Identity[] | null) ?? []));
  }
  return out;
}

// For each id, every id of the same person, itself included. Throws when the read fails:
// a caller must never treat a partial answer as the whole person.
export async function linkedBackerIds(backerIds: readonly string[]): Promise<Map<string, string[]>> {
  const ids = [...new Set(backerIds)];
  const fids = ids.flatMap((id) => FID.exec(id)?.[1] ?? []);
  const wallets = ids.filter((id) => WALLET.test(id)).map((id) => id.toLowerCase());

  const found = [
    ...(await identities("subject", ["farcaster"], fids)),
    ...(await identities("subject", ["wallet"], wallets)),
  ];
  const accountOf = new Map(found.map((r) => [`${r.provider}:${r.subject}`, r.account_id]));
  const accountFor = (id: string): string | undefined => {
    const acct = ACCT.exec(id)?.[1];
    if (acct) return acct.toLowerCase();
    const fid = FID.exec(id)?.[1];
    if (fid) return accountOf.get(`farcaster:${fid}`);
    return WALLET.test(id) ? accountOf.get(`wallet:${id.toLowerCase()}`) : undefined;
  };

  const accounts = [...new Set(ids.flatMap((id) => accountFor(id) ?? []))];
  const members = new Map<string, string[]>(accounts.map((a) => [a, [`acct:${a}`]]));
  for (const r of await identities("account_id", ["farcaster", "wallet"], accounts)) {
    members.get(r.account_id)?.push(r.provider === "farcaster" ? `fid:${r.subject}` : r.subject.toLowerCase());
  }

  return new Map(
    ids.map((id) => {
      const account = accountFor(id);
      return [id, [...new Set([id, ...((account && members.get(account)) || [])])]];
    }),
  );
}
