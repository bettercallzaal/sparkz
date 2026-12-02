import { test } from "node:test";
import assert from "node:assert/strict";
import { activityLabel, backerFid, labelWithNames, publicBackerLabels } from "./activity";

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

test("public backer labels: a FID resolves to its @username", async () => {
  const labels = await publicBackerLabels(["fid:19640"], async () => ({ username: "zaal" }));
  assert.equal(labels.get("fid:19640"), "@zaal");
});

test("public backer labels: a failed lookup falls back to a supporter", async () => {
  const labels = await publicBackerLabels(["fid:19640", "fid:7"], async (fid) => {
    if (fid === 7) return null;
    throw new Error("node down");
  });
  assert.equal(labels.get("fid:19640"), "a supporter");
  assert.equal(labels.get("fid:7"), "a supporter");
});

test("public backer labels: wallets and accounts stay a supporter and are never looked up", async () => {
  let calls = 0;
  const wallet = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";
  const labels = await publicBackerLabels([wallet, "acct:abc", "a@b.co"], async () => {
    calls++;
    return { username: "x" };
  });
  assert.equal(labels.get(wallet), "a supporter");
  assert.equal(labels.get("acct:abc"), "a supporter");
  assert.equal(labels.get("a@b.co"), "a supporter");
  assert.equal(calls, 0);
});

test("public backer labels: each distinct FID is looked up once", async () => {
  let calls = 0;
  await publicBackerLabels(["fid:1", "fid:1"], async () => {
    calls++;
    return { username: "a" };
  });
  assert.equal(calls, 1);
});
