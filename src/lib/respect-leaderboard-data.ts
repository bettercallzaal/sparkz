import type { SupabaseClient } from "@supabase/supabase-js";

const WALLET = /^0x[0-9a-f]{40}$/i;
const FID = /^fid:(\d+)$/;
const ACCOUNT = /^acct:([0-9a-f-]{36})$/i;

/** Server-only: resolve linked wallet identities for already-public backer rows. */
export async function walletsForBackers(
  supabase: SupabaseClient,
  backerIds: readonly string[],
): Promise<Map<string, string>> {
  const wallets = new Map<string, string>();
  const linkedAccountIds = new Map<string, string>();
  const fids: string[] = [];
  const accountIds: string[] = [];

  for (const id of backerIds) {
    if (WALLET.test(id)) wallets.set(id, id.toLowerCase());
    const fid = FID.exec(id);
    if (fid) fids.push(fid[1]!);
    const account = ACCOUNT.exec(id);
    if (account) {
      accountIds.push(account[1]!);
      linkedAccountIds.set(id, account[1]!);
    }
  }

  if (fids.length > 0) {
    const { data, error } = await supabase
      .from("account_identities")
      .select("account_id, subject")
      .eq("provider", "farcaster")
      .in("subject", [...new Set(fids)]);
    if (error) throw error;
    for (const row of (data ?? []) as { account_id: string; subject: string }[]) {
      linkedAccountIds.set(`fid:${row.subject}`, row.account_id);
      accountIds.push(row.account_id);
    }
  }

  const uniqueAccounts = [...new Set(accountIds)];
  if (uniqueAccounts.length > 0) {
    const { data, error } = await supabase
      .from("account_identities")
      .select("account_id, subject")
      .eq("provider", "wallet")
      .in("account_id", uniqueAccounts);
    if (error) throw error;
    const byAccount = new Map<string, string>();
    for (const row of (data ?? []) as { account_id: string; subject: string }[]) {
      if (WALLET.test(row.subject)) byAccount.set(row.account_id, row.subject.toLowerCase());
    }
    for (const [backerId, accountId] of linkedAccountIds) {
      const wallet = byAccount.get(accountId);
      if (wallet) wallets.set(backerId, wallet);
    }
  }
  return wallets;
}
