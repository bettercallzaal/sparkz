import { test } from "node:test";
import assert from "node:assert/strict";
import { MEMBER, publicBacker } from "./public-backers";

const WALLET = "0x1234567890abcdef1234567890abcdef12345678";

test("shows a Farcaster backer by name and links to their profile", () => {
  assert.deepEqual(publicBacker("fid:19640", 19640, "zaal"), { label: "@zaal", href: "https://farcaster.xyz/zaal" });
});
test("prefers the linked Farcaster name over the wallet", () => {
  assert.equal(publicBacker(WALLET, 19640, "zaal").label, "@zaal");
});
test("shows a wallet short, with a link to it", () => {
  const b = publicBacker(WALLET, null, null);
  assert.notEqual(b.label, WALLET);
  assert.equal(b.label.startsWith("0x1234"), true);
  assert.equal(b.href, `https://basescan.org/address/${WALLET}`);
});
test("never shows an email, an account id or a typed name", () => {
  for (const id of ["someone@example.com", "acct:3f2b8c1e-0000-4000-8000-000000000000", "Jane Doe", "deleted:12", "@a@example.com"]) {
    assert.deepEqual(publicBacker(id, null, null), { label: MEMBER, href: null });
  }
});
test("does not link a typed handle nobody proved", () => {
  assert.deepEqual(publicBacker("@someone", null, null), { label: "@someone", href: null });
});
test("never says supporter", () => {
  for (const id of ["fid:5", WALLET, "x@y.z", "acct:1"]) assert.doesNotMatch(publicBacker(id, null, null).label, /supporter/i);
});
