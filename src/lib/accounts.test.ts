import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { accountView, deleteAccountFor, linkedMethods, linkTo, signInWith } from "@/lib/accounts";
import { boosterId } from "@/lib/boost-state";
import { viewerIdentity } from "@/lib/moderation";

// Account linking for sign-in without crypto (migration 0011), against an in-memory database.
const FID = 4242;
const WALLET = "0x" + "ab".repeat(20);

let tables: FakeTables;

beforeEach(() => {
  tables = { accounts: [], account_identities: [] };
  setServiceClientForTests(fakeClient(tables));
});
afterEach(() => setServiceClientForTests(null));

function providersOf(accountId: string): string[] {
  return tables.account_identities
    .filter((r) => r.account_id === accountId)
    .map((r) => `${r.provider}:${r.subject}`)
    .sort();
}

test("first sign-in makes an account; the next one finds the same account", async () => {
  const first = await signInWith("google", "g-123");
  assert.match(first.accountId, /^[0-9a-f-]{36}$/);
  assert.equal(first.fid, null);
  assert.equal(first.address, null);
  assert.equal(tables.accounts.length, 1);

  const again = await signInWith("google", "g-123");
  assert.equal(again.accountId, first.accountId);
  assert.equal(tables.accounts.length, 1);
});

test("different providers with the same subject are different accounts", async () => {
  const a = await signInWith("github", "1");
  const b = await signInWith("apple", "1");
  assert.notEqual(a.accountId, b.accountId);
});

test("a Farcaster session links Google: one account holds the FID and Google, and Google sign-in carries the FID", async () => {
  const linked = await linkTo({ fid: FID, address: null }, "google", "g-1");
  assert.ok(linked && linked.ok);
  assert.equal(linked.account.fid, FID);
  assert.deepEqual(providersOf(linked.account.accountId), [`farcaster:${FID}`, "google:g-1"]);

  // Later, signing in with Google alone gives a session that still knows the FID.
  const viaGoogle = await signInWith("google", "g-1");
  assert.equal(viaGoogle.accountId, linked.account.accountId);
  assert.equal(viaGoogle.fid, FID);
});

test("one account can link several methods, and linking the same one twice is a no-op", async () => {
  const first = await linkTo({ fid: FID, address: null }, "email", "me@example.com");
  assert.ok(first && first.ok);
  const second = await linkTo({ fid: FID, address: null }, "github", "77");
  assert.ok(second && second.ok);
  const again = await linkTo({ fid: FID, address: null }, "github", "77");
  assert.ok(again && again.ok);
  assert.equal(tables.accounts.length, 1);
  assert.deepEqual(providersOf(first.account.accountId), ["email:me@example.com", `farcaster:${FID}`, "github:77"]);
});

test("an account session links a wallet-free provider to itself", async () => {
  const me = await signInWith("email", "me@example.com");
  const linked = await linkTo({ fid: null, address: null, accountId: me.accountId }, "apple", "apple-sub");
  assert.ok(linked && linked.ok);
  assert.equal(linked.account.accountId, me.accountId);
  assert.deepEqual(providersOf(me.accountId), ["apple:apple-sub", "email:me@example.com"]);
});

test("an identity that belongs to another account is refused, never moved", async () => {
  const other = await signInWith("google", "g-9");
  const res = await linkTo({ fid: FID, address: null }, "google", "g-9");
  assert.deepEqual(res, { ok: false, reason: "taken" });
  assert.deepEqual(providersOf(other.accountId), ["google:g-9"]);
});

test("a wallet session links, and the wallet rides along in the account view", async () => {
  const linked = await linkTo({ fid: null, address: WALLET }, "github", "5");
  assert.ok(linked && linked.ok);
  assert.equal(linked.account.address, WALLET);
  assert.equal(linked.account.fid, null);
});

test("no session means no link", async () => {
  assert.equal(await linkTo({ fid: null, address: null }, "github", "5"), null);
  assert.equal(tables.accounts.length, 0);
});

test("a session naming a deleted account falls back to its FID", async () => {
  const linked = await linkTo(
    { fid: FID, address: null, accountId: "00000000-0000-4000-8000-000000000000" },
    "github",
    "5",
  );
  assert.ok(linked && linked.ok);
  assert.notEqual(linked.account.accountId, "00000000-0000-4000-8000-000000000000");
  assert.equal(linked.account.fid, FID);
});

test("linkedMethods lists the account's ways in, and is empty for a session with no account", async () => {
  assert.deepEqual(await linkedMethods({ fid: FID, address: null }), []);
  await linkTo({ fid: FID, address: null }, "email", "me@example.com");
  const methods = await linkedMethods({ fid: FID, address: null });
  assert.deepEqual(
    methods.map((m) => `${m.provider}=${m.label ?? ""}`).sort(),
    [`email=me@example.com`, `farcaster=fid ${FID}`],
  );
});

test("accountView ignores a malformed FID or wallet subject", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  tables.accounts.push({ id });
  tables.account_identities.push(
    { account_id: id, provider: "farcaster", subject: "not-a-number" },
    { account_id: id, provider: "wallet", subject: "0xnope" },
  );
  assert.deepEqual(await accountView(id), { accountId: id, fid: null, address: null });
});

test("deleteAccountFor removes the account and every identity, the email included", async () => {
  const linked = await linkTo({ fid: FID, address: null }, "email", "me@example.com");
  assert.ok(linked && linked.ok);
  const keep = await signInWith("google", "someone-else");
  await deleteAccountFor({ fid: FID, address: null });
  assert.deepEqual(providersOf(linked.account.accountId), []);
  assert.deepEqual(tables.accounts.map((a) => a.id), [keep.accountId]);
});

test("an account with no FID or wallet boosts, reports and blocks as acct:<id>", () => {
  const accountId = "22222222-2222-4222-8222-222222222222";
  assert.equal(boosterId({ fid: null, address: null, accountId }), `acct:${accountId}`);
  assert.equal(viewerIdentity({ fid: null, address: null, accountId }), `acct:${accountId}`);
  // A linked FID or wallet still wins, so earlier boosts and Hearths keep matching.
  assert.equal(boosterId({ fid: FID, address: null, accountId }), `fid:${FID}`);
  assert.equal(viewerIdentity({ fid: null, address: WALLET, accountId }), WALLET);
  assert.equal(boosterId(null), null);
});
