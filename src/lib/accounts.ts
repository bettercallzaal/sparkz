import { randomUUID } from "node:crypto";
import { getServiceClient } from "@/lib/supabase/server";
import type { SessionClaims } from "@/lib/session";

// Sparkz accounts for sign-in without crypto (migration 0011, ORD-1045 item 1).
//
// A person who signs in with Apple, Google, GitHub or an email code gets an account row,
// and each way they can sign in is a row in account_identities. A Farcaster or wallet
// session that never links anything has no account and works exactly as before.
//
// Linking: a signed-in person (any session: Farcaster, wallet or account) can add another
// way to sign in. The current session's account is found (or made, with the FID or wallet
// attached), then the new identity joins it. An identity that already belongs to a
// DIFFERENT account is refused, never moved: merging two accounts silently would hand one
// person's boosts and Hearths to whoever signed in second.
//
// When an account has a FID or a wallet linked, its session carries them
// (mintAccountSession), so Hearth ownership, boosts and the alpha and allowlist rules
// (lib/alpha-access.ts) see the same identity they always did.
//
// Server-only: it uses the service client, which bypasses RLS. Callers have already
// verified the identity (an OAuth code exchange, an email code, or a signed session).

export const PROVIDERS = ["farcaster", "wallet", "apple", "google", "github", "email"] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface AccountView {
  accountId: string;
  fid: number | null;
  address: string | null;
}

export interface LinkedMethod {
  provider: Provider;
  /** What the person sees for it on the Me page: the email, the FID, a short wallet, or nothing. */
  label: string | null;
}

export type LinkResult = { ok: true; account: AccountView } | { ok: false; reason: "taken" };

type IdentityRow = { account_id: string; provider: Provider; subject: string };

const UNIQUE_VIOLATION = "23505";

async function ownerOf(provider: Provider, subject: string): Promise<string | null> {
  const { data, error } = await getServiceClient()
    .from("account_identities")
    .select("account_id")
    .eq("provider", provider)
    .eq("subject", subject)
    .maybeSingle();
  if (error) throw error;
  return (data as { account_id: string } | null)?.account_id ?? null;
}

async function accountExists(accountId: string): Promise<boolean> {
  const { data, error } = await getServiceClient()
    .from("accounts")
    .select("id")
    .eq("id", accountId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

async function createAccount(): Promise<string> {
  const id = randomUUID();
  const { error } = await getServiceClient().from("accounts").insert({ id });
  if (error) throw error;
  return id;
}

// Attach an identity to an account. Returns the account that owns it afterwards: this one,
// or another one when the identity was already taken (including by a concurrent request).
async function attach(accountId: string, provider: Provider, subject: string): Promise<string> {
  const existing = await ownerOf(provider, subject);
  if (existing) return existing;
  const { error } = await getServiceClient()
    .from("account_identities")
    .insert({ account_id: accountId, provider, subject });
  if (!error) return accountId;
  if (error.code !== UNIQUE_VIOLATION) throw error;
  const winner = await ownerOf(provider, subject);
  if (!winner) throw error;
  return winner;
}

// The account as a session sees it: its id plus the FID and wallet it has linked.
export async function accountView(accountId: string): Promise<AccountView> {
  const rows = await identitiesOf(accountId);
  const fc = rows.find((r) => r.provider === "farcaster");
  const wallet = rows.find((r) => r.provider === "wallet");
  const fid = fc ? Number(fc.subject) : NaN;
  return {
    accountId,
    fid: Number.isInteger(fid) && fid > 0 ? fid : null,
    address: wallet && /^0x[0-9a-f]{40}$/.test(wallet.subject) ? wallet.subject : null,
  };
}

async function identitiesOf(accountId: string): Promise<IdentityRow[]> {
  const { data, error } = await getServiceClient()
    .from("account_identities")
    .select("account_id, provider, subject")
    .eq("account_id", accountId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as IdentityRow[]) ?? [];
}

// Sign in with a verified non-crypto identity: its account, made on first sign-in.
export async function signInWith(provider: Provider, subject: string): Promise<AccountView> {
  const existing = await ownerOf(provider, subject);
  if (existing) return accountView(existing);
  const fresh = await createAccount();
  const owner = await attach(fresh, provider, subject);
  // Lost a race with a concurrent first sign-in: use the winner's account. The empty row
  // left behind holds nothing about anyone.
  return accountView(owner);
}

// The account behind the current session, made when a Farcaster or wallet session links
// its first extra sign-in. Null for no session.
async function accountForSession(claims: SessionClaims): Promise<string | null> {
  if (claims.accountId && (await accountExists(claims.accountId))) return claims.accountId;
  if (claims.fid) {
    const byFid = await ownerOf("farcaster", String(claims.fid));
    if (byFid) return byFid;
  }
  if (claims.address) {
    const byWallet = await ownerOf("wallet", claims.address.toLowerCase());
    if (byWallet) return byWallet;
  }
  if (!claims.fid && !claims.address) return null;
  const fresh = await createAccount();
  let owner = fresh;
  if (claims.fid) owner = await attach(owner, "farcaster", String(claims.fid));
  if (claims.address) {
    const walletOwner = await attach(owner, "wallet", claims.address.toLowerCase());
    // The wallet already sits on another account: keep the FID's account and leave the
    // wallet where it is.
    if (walletOwner !== owner && claims.fid) return owner;
    owner = walletOwner;
  }
  return owner;
}

// Add a verified identity to the signed-in person's account.
export async function linkTo(claims: SessionClaims, provider: Provider, subject: string): Promise<LinkResult | null> {
  const accountId = await accountForSession(claims);
  if (!accountId) return null;
  const owner = await attach(accountId, provider, subject);
  if (owner !== accountId) return { ok: false, reason: "taken" };
  return { ok: true, account: await accountView(accountId) };
}

function shortWallet(a: string): string {
  return `${a.slice(0, 6)}...${a.slice(-4)}`;
}

// The account a session already has. Never makes one, unlike accountForSession.
async function existingAccount(claims: SessionClaims): Promise<string | null> {
  if (claims.accountId) return claims.accountId;
  const byFid = claims.fid ? await ownerOf("farcaster", String(claims.fid)) : null;
  if (byFid) return byFid;
  return claims.address ? ownerOf("wallet", claims.address.toLowerCase()) : null;
}

// Every wallet on the signed-in person's account, lower-cased, oldest first. An account can
// hold several (Zaal, 31 Dec 2026: "Let me add wallets").
export async function linkedWallets(claims: SessionClaims): Promise<string[]> {
  const accountId = await existingAccount(claims);
  if (!accountId) return [];
  return (await identitiesOf(accountId)).filter((r) => r.provider === "wallet").map((r) => r.subject);
}

export type UnlinkResult = { ok: true; account: AccountView } | { ok: false; reason: "not-yours" | "last-way-in" };

// Take a wallet off the signed-in person's own account. The last way to sign in stays, or
// nobody could ever open the account again.
export async function unlinkWallet(claims: SessionClaims, address: string): Promise<UnlinkResult> {
  const subject = address.toLowerCase();
  const accountId = await existingAccount(claims);
  const rows = accountId ? await identitiesOf(accountId) : [];
  if (!accountId || !rows.some((r) => r.provider === "wallet" && r.subject === subject)) {
    return { ok: false, reason: "not-yours" };
  }
  if (rows.length === 1) return { ok: false, reason: "last-way-in" };
  const { error } = await getServiceClient()
    .from("account_identities")
    .delete()
    .eq("account_id", accountId)
    .eq("provider", "wallet")
    .eq("subject", subject);
  if (error) throw error;
  return { ok: true, account: await accountView(accountId) };
}

// The ways the signed-in person can sign in, for the Me page. Empty for a session with no
// account (a Farcaster or wallet session that never linked anything).
export async function linkedMethods(claims: SessionClaims): Promise<LinkedMethod[]> {
  const accountId = await existingAccount(claims);
  if (!accountId) return [];
  const rows = await identitiesOf(accountId);
  return rows.map((r) => ({
    provider: r.provider,
    label:
      r.provider === "email"
        ? r.subject
        : r.provider === "farcaster"
          ? `fid ${r.subject}`
          : r.provider === "wallet"
            ? shortWallet(r.subject)
            : null,
  }));
}

// Every key each person is stored under. Input: the keys rows are written with ("fid:<n>",
// a wallet, "acct:<id>"). Output per key: that key plus the Farcaster ID, wallets and account
// linked to it, so a block placed on one of them is seen from any other. Throws on a failed
// read. Batched, because a Hearth can have many backers.
const KEY_BATCH = 100;

export async function linkedKeys(keys: string[]): Promise<Map<string, Set<string>>> {
  const clean = [...new Set(keys.map((k) => (/^0x/i.test(k) ? k.toLowerCase() : k)))];
  const supabase = getServiceClient();
  const accountOf = new Map<string, string>();
  const keyOf = (r: IdentityRow) => (r.provider === "farcaster" ? `fid:${r.subject}` : r.subject.toLowerCase());
  const read = async (column: "subject" | "account_id", values: string[]): Promise<IdentityRow[]> => {
    const rows: IdentityRow[] = [];
    for (let i = 0; i < values.length; i += KEY_BATCH) {
      const { data, error } = await supabase
        .from("account_identities")
        .select("account_id, provider, subject")
        .in("provider", ["farcaster", "wallet"])
        .in(column, values.slice(i, i + KEY_BATCH));
      if (error) throw error;
      rows.push(...((data as IdentityRow[]) ?? []));
    }
    return rows;
  };
  for (const k of clean) if (k.startsWith("acct:")) accountOf.set(k, k.slice("acct:".length));
  const subjects = clean.filter((k) => !k.startsWith("acct:")).map((k) => k.replace(/^fid:/, ""));
  for (const r of await read("subject", subjects)) accountOf.set(keyOf(r), r.account_id);

  const members = new Map<string, Set<string>>();
  for (const id of accountOf.values()) members.set(id, new Set([`acct:${id}`]));
  for (const r of await read("account_id", [...members.keys()])) members.get(r.account_id)?.add(keyOf(r));

  return new Map(clean.map((k) => [k, new Set([k, ...(members.get(accountOf.get(k) ?? "") ?? [])])]));
}

// Every way the signed-in person is known, for account deletion (POST /api/account/delete).
// The session's own FID, wallet and account, plus the accounts those reach and every FID
// and wallet linked to them, so rows written under any one of those keys are found.
export interface DeletionIdentities {
  accountIds: string[];
  fids: number[];
  /** Lower-cased 0x addresses. */
  addresses: string[];
}

export async function resolveIdentities(claims: SessionClaims): Promise<DeletionIdentities> {
  const accountIds = new Set<string>();
  const fids = new Set<number>();
  const addresses = new Set<string>();
  if (claims.fid) fids.add(claims.fid);
  if (claims.address) addresses.add(claims.address.toLowerCase());
  if (claims.accountId) accountIds.add(claims.accountId);
  for (const fid of [...fids]) {
    const a = await ownerOf("farcaster", String(fid));
    if (a) accountIds.add(a);
  }
  for (const address of [...addresses]) {
    const a = await ownerOf("wallet", address);
    if (a) accountIds.add(a);
  }
  for (const id of accountIds) {
    for (const row of await identitiesOf(id)) {
      if (row.provider === "farcaster") {
        const fid = Number(row.subject);
        if (Number.isInteger(fid) && fid > 0) fids.add(fid);
      } else if (row.provider === "wallet" && /^0x[0-9a-f]{40}$/.test(row.subject.toLowerCase())) {
        addresses.add(row.subject.toLowerCase());
      }
    }
  }
  return { accountIds: [...accountIds], fids: [...fids], addresses: [...addresses] };
}

// The accounts and every way to sign in to them, the stored email included. The account
// row goes first: in Postgres its identities cascade in the same statement, so there is no
// state with an account and no way in. Where there is no cascade (the test client) a retry
// still finds the leftover identities, because resolveIdentities reads them by account.
export async function deleteAccounts(accountIds: string[]): Promise<void> {
  const supabase = getServiceClient();
  for (const id of accountIds) {
    const { error: accErr } = await supabase.from("accounts").delete().eq("id", id);
    if (accErr) throw accErr;
    const { error: idErr } = await supabase.from("account_identities").delete().eq("account_id", id);
    if (idErr) throw idErr;
  }
}

export async function deleteAccountFor(claims: SessionClaims): Promise<void> {
  await deleteAccounts((await resolveIdentities(claims)).accountIds);
}
