import { test } from "node:test";
import assert from "node:assert/strict";
import { activityLabel, backerFid, labelWithNames } from "./activity";

test("a signed-in Farcaster backer shows as its verified FID", () => {
  assert.equal(activityLabel("fid:19640"), "Farcaster fid 19640");
});

test("an email backer never shows", () => {
  assert.equal(activityLabel("someone@example.com"), "a supporter");
});

test("a wallet is hidden by default, like the public page", () => {
  assert.equal(activityLabel("0x7234c36a71ec237c2ae7698e8916e0735001e9af"), "a Sparkz member");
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
