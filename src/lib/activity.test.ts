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
