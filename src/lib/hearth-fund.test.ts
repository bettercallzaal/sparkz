import { test } from "node:test";
import assert from "node:assert/strict";
import { FUND_NOTE, isCrowdstakeFundUrl } from "./hearth-fund";
import { updateHearthSchema } from "./validation/schemas";

const A = "0x1234567890abcdef1234567890ABCDEF12345678";
const HID = "6f1c2c1e-2b8f-4a2e-9d0e-1a2b3c4d5e6f";

test("isCrowdstakeFundUrl accepts a crowdstake.fun fund link", () => {
  assert.equal(isCrowdstakeFundUrl(`https://crowdstake.fun/app/?i=${A}`), true);
  assert.equal(isCrowdstakeFundUrl(`https://crowdstake.fun/app?i=${A}`), true);
  // The chain hint crowdstake adds for multi-chain funds (its README: ?i=<manager>&c=<chainId>).
  assert.equal(isCrowdstakeFundUrl(`https://crowdstake.fun/app/?i=${A}&c=100`), true);
  // Breadchain's own live fund on Gnosis, from the crowdstake.fun README.
  assert.equal(isCrowdstakeFundUrl("https://crowdstake.fun/app/?i=0xB38B15ad418202D3FdC1A139cEc51A8c13f59CB6"), true);
});

test("isCrowdstakeFundUrl refuses any other host, scheme, path or a missing address", () => {
  for (const bad of [
    `http://crowdstake.fun/app/?i=${A}`,
    `https://crowdstake.fun.evil.xyz/app/?i=${A}`,
    `https://evil.xyz/app/?i=${A}`,
    `https://user@crowdstake.fun/app/?i=${A}`,
    `https://crowdstake.fun/deploy?i=${A}`,
    "https://crowdstake.fun/app/?i=0x123",
    "https://crowdstake.fun/app/",
    "javascript:alert(1)",
    "not a url",
  ]) {
    assert.equal(isCrowdstakeFundUrl(bad), false, bad);
  }
});

test("updateHearthSchema takes a fund link, or an empty string to clear it", () => {
  assert.equal(updateHearthSchema.safeParse({ hearth_id: HID, links: { fund: `https://crowdstake.fun/app/?i=${A}` } }).success, true);
  assert.equal(updateHearthSchema.safeParse({ hearth_id: HID, links: { fund: "" } }).success, true);
});

test("updateHearthSchema refuses a fund link that is not a crowdstake fund", () => {
  assert.equal(updateHearthSchema.safeParse({ hearth_id: HID, links: { fund: "https://example.com/fund" } }).success, false);
});

test("FUND_NOTE states the risk plainly and has no em dash", () => {
  assert.match(FUND_NOTE, /can be lost/);
  assert.ok(!FUND_NOTE.includes("\u2014"));
  // Plain words: where the page opens, who runs it, who holds the money. The
  // outside site's address stays so the visitor sees where the link goes.
  assert.match(FUND_NOTE, /crowdstake\.fun/);
  assert.match(FUND_NOTE, /run by someone else/);
  assert.match(FUND_NOTE, /Sparkz does not hold the money/);
  assert.ok(!/morpho|vault|breadchain/i.test(FUND_NOTE));
});

test("FUND_NOTE makes no promise about the outside site's rules", () => {
  // The whole note, word for word, so any change to it shows up here.
  assert.equal(
    FUND_NOTE,
    "This button opens this Hearth's fund page on another site, crowdstake.fun. That site is run by someone else, and Sparkz does not hold the money. Read its rules for taking money back before you deposit. If the outside service that keeps the deposits fails, deposits can be lost.",
  );
  // Sparkz only checks the shape of the link. It cannot know when a deposit can
  // be taken back or what pays for the goals, so the note must not say either.
  assert.ok(!/take it back any time/i.test(FUND_NOTE));
  assert.ok(!/any time/i.test(FUND_NOTE));
  assert.ok(!/only the interest pays/i.test(FUND_NOTE));
  assert.ok(!/interest/i.test(FUND_NOTE));
});
