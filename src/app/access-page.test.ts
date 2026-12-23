import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canManageHearth } from "@/lib/can-manage";

// The /access page ("What you can do") is a check-mark table of features by sign-in.
// Its rows must stay true to the code; these tests pin the claims that would mislead
// people if they drifted.
const PAGE = join(process.cwd(), "src", "app", "access", "page.tsx");
const src = readFileSync(PAGE, "utf8");

const row = (feature: string) => {
  const m = src.match(new RegExp(`feature: "${feature}", tiers: \\[([^\\]]*)\\]`));
  assert.ok(m, `row "${feature}" is on the page`);
  return m[1];
};

test("access page lists the five ways in", () => {
  for (const t of ['"out"', '"email"', '"wallet"', '"farcaster"', '"account"']) assert.match(src, new RegExp(`key: ${t}`));
});

test("boosting needs a wallet or Farcaster sign-in, not just looking", () => {
  const r = row("Boost a Hearth");
  assert.doesNotMatch(r, /"out"|"email"/);
  assert.match(r, /"wallet"/);
  assert.match(r, /"farcaster"/);
});

test("Hearth creation is admin-only", () => {
  assert.equal(row("Open a Hearth").trim(), "");
  assert.match(src, /note: "Admins create Hearths"/);
});

test("a Hearth is run by the wallet or the Farcaster account that owns it, matching the owner check", () => {
  assert.equal(row("Run your Hearth: Sparks, bounties, settings").trim(), '"wallet", "farcaster"');
  const wallet = "0xabcdef0123456789abcdef0123456789abcdef01";
  // A wallet-only session (no FID) runs a Hearth whose owner_wallet is that wallet.
  assert.equal(canManageHearth({ admin: false, fid: null, address: wallet }, null, wallet), true);
  assert.equal(canManageHearth({ admin: false, fid: null, address: wallet }, 123), false);
  assert.equal(canManageHearth({ admin: false, fid: 123 }, 123), true);
});

test("opening a Hearth says admins create Hearths", () => {
  assert.match(src, /Admins create Hearths/);
});

test("no check-mark or dot characters as marks", () => {
  assert.doesNotMatch(src, /✓|·/);
});

test("Google, Apple and GitHub are a live way in, with their own column", () => {
  assert.doesNotMatch(src, /sign-in is coming/);
  assert.match(src, /key: "account", name: "Google, Apple or GitHub"/);
});

test("the account column says it is not in the App Store iPhone app yet", () => {
  assert.match(src, /key: "account"[^}]*how: "On the website\. Not in the App Store iPhone app yet"/);
  assert.doesNotMatch(src, /Apple only/);
});

test("an Apple, Google or GitHub account can boost and see backings, not claim or run", () => {
  assert.match(row("Boost a Hearth"), /"account"/);
  assert.match(row("See the Hearths you back on My Hearths"), /"account"/);
  assert.doesNotMatch(row("Claim the free ZAO Member hat"), /"account"/);
  assert.doesNotMatch(row("See your activity and backings on Me"), /"account"/);
  assert.doesNotMatch(row("Run your Hearth: Sparks, bounties, settings"), /"account"/);
});

test("the wallet and Farcaster columns are named by the real method", () => {
  assert.match(src, /key: "wallet", name: "Crypto wallet"/);
  assert.match(src, /key: "farcaster", name: "Farcaster"/);
});

test("the hat is called a hat, and the page says it opens soon", () => {
  assert.doesNotMatch(src, /badge/i);
  assert.match(src, /feature: "Claim the free ZAO Member hat"[^}]*note: "Opens soon\./);
});

test("joining a team says it needs a wallet address", () => {
  assert.match(src, /feature: "Join a Spark's team"[^}]*note: "[^"]*wallet address/);
});

test("no em dash in the page copy", () => {
  assert.doesNotMatch(src, /—/);
});
