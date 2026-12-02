import { test } from "node:test";
import assert from "node:assert/strict";
import { activityLabel, backerFid, labelWithNames } from "./activity";

test("a signed-in Farcaster backer shows as its verified FID", () => {
  assert.equal(activityLabel("fid:19640"), "Farcaster fid 19640");
});

test("an email backer never shows", () => {
  assert.equal(activityLabel("someone@example.com"), "a supporter");
});

test("a wallet is hidden in public activity", () => {
  assert.equal(activityLabel("0x7234c36a71ec237c2ae7698e8916e0735001e9af"), "a supporter");
});

test("a handle shows as given", () => {
  assert.equal(activityLabel("@zaal"), "@zaal");
});

test("a malformed fid id falls back to the public mask", () => {
  assert.equal(activityLabel("fid:abc"), "a supporter");
});

test("a Farcaster backer shows as @username when the name is known", () => {
  const names = new Map([[19640, "zaal"]]);
  assert.equal(labelWithNames("fid:19640", names), "@zaal");
});

test("a Farcaster backer falls back to its FID when the name is unknown", () => {
  assert.equal(labelWithNames("fid:1110800", new Map()), "Farcaster fid 1110800");
});

test("non-Farcaster backers keep the public mask", () => {
  const names = new Map([[19640, "zaal"]]);
  assert.equal(labelWithNames("someone@example.com", names), "a supporter");
});

test("backerFid reads only a clean fid id", () => {
  assert.equal(backerFid("fid:42"), 42);
  assert.equal(backerFid("fid:abc"), null);
  assert.equal(backerFid("@zaal"), null);
});

// Week focus 4: account and wallet backers who linked Farcaster show as that account.
test("an account or wallet backer with a linked Farcaster sign-in resolves to its FID", async () => {
  const { setServiceClientForTests } = await import("@/lib/supabase/server");
  const { fakeClient } = await import("@/lib/db/fake-client");
  const { linkedFids } = await import("./activity");
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const W = "0x" + "ab".repeat(20);
  const lonely = "0x" + "cd".repeat(20);
  setServiceClientForTests(
    fakeClient({
      account_identities: [
        { account_id: A, provider: "farcaster", subject: "19640" },
        { account_id: B, provider: "wallet", subject: W },
        { account_id: B, provider: "farcaster", subject: "3" },
        { account_id: "33333333-3333-4333-8333-333333333333", provider: "wallet", subject: lonely },
      ],
    }),
  );
  try {
    const linked = await linkedFids([`acct:${A}`, W, lonely, "someone@example.com", "fid:7"]);
    assert.equal(linked.get(`acct:${A}`), 19640);
    assert.equal(linked.get(W), 3);
    assert.equal(linked.has(lonely), false); // wallet with no Farcaster stays a supporter
    assert.equal(linked.has("someone@example.com"), false);
    assert.equal(linked.has("fid:7"), false); // already a FID, read directly
    const names = new Map([[3, "dwr"]]);
    assert.equal(labelWithNames(W, names, linked), "@dwr");
    assert.equal(labelWithNames(`acct:${A}`, names, linked), "Farcaster fid 19640");
    assert.equal(labelWithNames(lonely, names, linked), "a supporter");
  } finally {
    setServiceClientForTests(null);
  }
});

test("no account or wallet backers means no database read", async () => {
  const { setServiceClientForTests } = await import("@/lib/supabase/server");
  const { linkedFids } = await import("./activity");
  setServiceClientForTests({ from() { throw new Error("should not read"); } } as never);
  try {
    assert.equal((await linkedFids(["fid:1", "@someone", "x@y.z"])).size, 0);
  } finally {
    setServiceClientForTests(null);
  }
});

// ORD-1176 x PR #568: a linked Farcaster name must never leak a backer whose privacy
// settings hide them from the viewer. Wallet backer + linked Farcaster sign-in + private
// profile and wallet: a stranger reads "a supporter"; the backer themselves (and anyone the
// backer opened up to) read the name.
test("a wallet backer with a linked Farcaster sign-in but a private wallet reads a supporter to a stranger", async () => {
  const { setServiceClientForTests } = await import("@/lib/supabase/server");
  const { fakeClient } = await import("@/lib/db/fake-client");
  const { activityLabels } = await import("./activity");
  const W = "0x" + "ab".repeat(20);
  const STRANGER = "fid:4242";
  const FRIEND = "fid:5151";
  const ACCT = "44444444-4444-4444-8444-444444444444";
  const tables = {
    account_identities: [
      { account_id: ACCT, provider: "wallet", subject: W },
      { account_id: ACCT, provider: "farcaster", subject: "777" },
    ],
    follows: [
      { follower_id: W, followee_id: FRIEND },
      { follower_id: FRIEND, followee_id: W },
    ],
    user_blocks: [] as Record<string, unknown>[],
    profiles: [] as Record<string, unknown>[],
    wallet_visibility: [] as Record<string, unknown>[],
  };
  setServiceClientForTests(fakeClient(tables));
  process.env.HYPERSNAP_NODE_URL = "http://node.test";
  process.env.HYPERSNAP_FALLBACK_URL = "off";
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        messages: [{ data: { userDataBody: { type: "USER_DATA_TYPE_USERNAME", value: "linkedname" } } }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;
  try {
    // Defaults are Private: no profile or wallet row at all.
    for (const viewer of [null, STRANGER, FRIEND]) {
      const label = (await activityLabels([W], viewer)).get(W);
      assert.equal(label, "a supporter", `viewer ${viewer}`);
    }
    // The backer themselves always see their own name.
    assert.equal((await activityLabels([W], W)).get(W), "@linkedname");
    // A friends-only profile and wallet: the mutual follow sees the name, a stranger does not.
    tables.profiles.push({ person_id: W, nickname: null, visibility: "friends" });
    tables.wallet_visibility.push({ person_id: W, address: W, visibility: "friends" });
    assert.equal((await activityLabels([W], FRIEND)).get(W), "@linkedname");
    assert.equal((await activityLabels([W], STRANGER)).get(W), "a supporter");
    // A public profile with a private wallet is still capped by the wallet: hidden.
    tables.profiles[0].visibility = "public";
    tables.wallet_visibility[0].visibility = "private";
    assert.equal((await activityLabels([W], STRANGER)).get(W), "a supporter");
    // Both public: anyone sees the linked name.
    tables.wallet_visibility[0].visibility = "public";
    assert.equal((await activityLabels([W], STRANGER)).get(W), "@linkedname");
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.HYPERSNAP_NODE_URL;
    delete process.env.HYPERSNAP_FALLBACK_URL;
    setServiceClientForTests(null);
  }
});
