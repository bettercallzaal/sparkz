import { test } from "node:test";
import assert from "node:assert/strict";
import { HIDDEN_PERSON, canSee, nicknameSchema, personLabel, strictest, type Relationship, type Visibility } from "./profile-privacy";

const OWNER: Relationship = { isOwner: true, isFriend: false, blocked: false };
const FRIEND: Relationship = { isOwner: false, isFriend: true, blocked: false };
const STRANGER: Relationship = { isOwner: false, isFriend: false, blocked: false };
const BLOCKED_FRIEND: Relationship = { isOwner: false, isFriend: true, blocked: true };

// The truth table: who sees a thing at each level.
const table: [Relationship, string, Record<Visibility, boolean>][] = [
  [OWNER, "owner", { public: true, friends: true, private: true }],
  [FRIEND, "friend", { public: true, friends: true, private: false }],
  [STRANGER, "stranger", { public: true, friends: false, private: false }],
  [BLOCKED_FRIEND, "blocked friend", { public: false, friends: false, private: false }],
];

for (const [rel, name, expect] of table) {
  for (const level of ["public", "friends", "private"] as const) {
    test(`${name} ${expect[level] ? "sees" : "does not see"} a ${level} item`, () => {
      assert.equal(canSee(rel, [level]), expect[level]);
    });
  }
}

test("no level given means the private default", () => {
  assert.equal(canSee(STRANGER, []), false);
  assert.equal(canSee(FRIEND, []), false);
  assert.equal(canSee(OWNER, []), true);
});

test("a public wallet on a private profile stays private", () => {
  assert.equal(strictest(["private", "public"]), "private");
  assert.equal(canSee(FRIEND, ["private", "public"]), false);
  assert.equal(canSee(FRIEND, ["friends", "public"]), true);
  assert.equal(canSee(STRANGER, ["public", "friends"]), false);
});

test("nicknames: 2 to 32 safe characters, never a wallet or a handle", () => {
  assert.equal(nicknameSchema.safeParse("  zaal  ").data, "zaal");
  assert.equal(nicknameSchema.safeParse("Zaal P_2.0-x").success, true);
  for (const bad of ["z", "x".repeat(33), "@zaal", "0xabc", "0X12", "zaal%", "_zaal", "<b>"]) {
    assert.equal(nicknameSchema.safeParse(bad).success, false, bad);
  }
});

test("personLabel prefers nickname, then @username, then FID, then a visible wallet", () => {
  const w = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";
  assert.equal(personLabel({ nickname: "Zed", username: "zaal", fid: 1, visibleWallet: w }), "Zed");
  assert.equal(personLabel({ nickname: null, username: "zaal", fid: 1, visibleWallet: null }), "@zaal");
  assert.equal(personLabel({ nickname: null, username: null, fid: 19640, visibleWallet: null }), "Farcaster fid 19640");
  assert.equal(personLabel({ nickname: null, username: null, visibleWallet: w }), "0x7234...e9af");
  assert.equal(personLabel({ nickname: null, username: null, visibleWallet: null }), HIDDEN_PERSON);
});
