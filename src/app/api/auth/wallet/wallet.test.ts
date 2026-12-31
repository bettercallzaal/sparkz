import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { ADD_WALLET_STATEMENT } from "@/lib/add-wallet";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { mintAddressSession, mintNonceCookie, mintSession, NONCE_COOKIE, readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { setOnChainVerifyForTests } from "@/lib/siwe";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { DELETE, GET, POST } from "./route";

// Adding and removing wallets on one's own account, against an in-memory database. Every
// key here is made for the test.
const FID = 31337;
let tables: FakeTables;
let n = 0;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  tables = { accounts: [], account_identities: [] };
  setServiceClientForTests(fakeClient(tables));
  setOnChainVerifyForTests(async () => false);
  resetMemoryLimits();
});

const wallet = () => privateKeyToAccount(generatePrivateKey());
const low = (w: PrivateKeyAccount) => w.address.toLowerCase();

function req(method: string, cookies: Record<string, string | undefined>, body?: unknown, crossSite = false) {
  const headers = new Headers({
    "content-type": "application/json",
    origin: crossSite ? "https://evil.example" : "https://trysparkz.com",
    "sec-fetch-site": crossSite ? "cross-site" : "same-origin",
  });
  const jar = Object.entries(cookies).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("; ");
  if (jar) headers.set("cookie", jar);
  return new NextRequest("https://trysparkz.com/api/auth/wallet", { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
}

async function add(session: string | undefined, w: PrivateKeyAccount, over: { statement?: string; signer?: PrivateKeyAccount; crossSite?: boolean; nonce?: string } = {}) {
  const nonce = over.nonce ?? `${++n}`.padStart(32, "a");
  const now = new Date();
  const message = createSiweMessage({
    address: w.address, chainId: 8453, domain: "trysparkz.com", uri: "https://trysparkz.com/profile", version: "1", nonce,
    issuedAt: now, expirationTime: new Date(now.getTime() + 300_000), statement: over.statement ?? ADD_WALLET_STATEMENT,
  });
  const signature = await (over.signer ?? w).signMessage({ message });
  return POST(req("POST", { [SESSION_COOKIE]: session, [NONCE_COOKIE]: mintNonceCookie(nonce)! }, { message, signature }, over.crossSite));
}

const sessionOf = (res: Response) => /sparkz_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")![1];
const walletsOf = async (res: Response) => ((await res.json()) as { data: { wallets: string[] } }).data.wallets;

test("a Farcaster session adds two wallets, keeps its FID, and reads both back", async () => {
  const [a, b] = [wallet(), wallet()];
  const first = await add(mintSession(FID)!, a);
  assert.equal(first.status, 200);
  const second = await add(sessionOf(first), b);
  assert.deepEqual(await walletsOf(second), [low(a), low(b)]);
  const claims = readSessionClaims(sessionOf(second))!;
  assert.equal(claims.fid, FID);
  assert.equal(claims.address, low(a));
  // The cookie from before the change finds the same account.
  assert.deepEqual(await walletsOf(await GET(req("GET", { [SESSION_COOKIE]: mintSession(FID)! }))), [low(a), low(b)]);
});

test("a wallet session adds a second wallet and stays the first", async () => {
  const [a, b] = [wallet(), wallet()];
  const res = await add(mintAddressSession(a.address)!, b);
  assert.deepEqual(await walletsOf(res), [low(a), low(b)]);
  assert.equal(readSessionClaims(sessionOf(res))!.address, low(a));
});

test("adding needs a session, the wallet's own signature, the right words and the same site", async () => {
  const w = wallet();
  assert.equal((await add(undefined, w)).status, 401);
  assert.equal((await add(mintSession(FID)!, w, { signer: wallet() })).status, 401);
  assert.equal((await add(mintSession(FID)!, w, { statement: "Sign in to Sparkz." })).status, 401);
  assert.equal((await add(mintSession(FID)!, w, { crossSite: true })).status, 403);
  assert.equal(tables.account_identities.length, 0);
});

test("one signature works once", async () => {
  const nonce = "b".repeat(32);
  assert.equal((await add(mintSession(FID)!, wallet(), { nonce })).status, 200);
  assert.equal((await add(mintSession(FID)!, wallet(), { nonce })).status, 401);
});

test("a wallet on somebody else's account is refused and not moved", async () => {
  const w = wallet();
  await add(mintSession(FID)!, w);
  const res = await add(mintSession(FID + 1)!, w);
  assert.equal(res.status, 409);
  assert.deepEqual(await walletsOf(await GET(req("GET", { [SESSION_COOKIE]: mintSession(FID)! }))), [low(w)]);
});

test("removing takes off only your own wallet, and never the last way in", async () => {
  const [a, b, theirs] = [wallet(), wallet(), wallet()];
  await add(mintSession(FID)!, theirs);
  const session = sessionOf(await add(mintAddressSession(a.address)!, b));
  assert.equal((await DELETE(req("DELETE", { [SESSION_COOKIE]: session }, { address: theirs.address }))).status, 404);
  assert.equal((await DELETE(req("DELETE", {}, { address: a.address }))).status, 401);
  const gone = await DELETE(req("DELETE", { [SESSION_COOKIE]: session }, { address: a.address }));
  assert.deepEqual(await walletsOf(gone), [low(b)]);
  const now = sessionOf(gone);
  assert.equal(readSessionClaims(now)!.address, low(b));
  assert.equal((await DELETE(req("DELETE", { [SESSION_COOKIE]: now }, { address: b.address }))).status, 409);
  assert.equal(tables.account_identities.length, 3);
});

test("signed out, the list is empty", async () => {
  assert.deepEqual(await walletsOf(await GET(req("GET", {}))), []);
});
