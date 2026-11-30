import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  mintAccountSession,
  mintSession,
  mintSignedValue,
  readSessionClaims,
  readSignedValue,
} from "@/lib/session";
import { isAlphaAllowed } from "@/lib/alpha-access";
import { accountSessionValue, linkClaimsFrom } from "@/lib/account-sign-in";
import { signInResultIsError, signInResultMessage } from "@/lib/sign-in-results";

// The session claim for Sparkz accounts, the signed OAuth state value, and the alpha rule.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ID = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
});
afterEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
});

test("an account session round-trips, with or without a linked FID and wallet", () => {
  const plain = mintAccountSession({ accountId: ID, fid: null, address: null });
  assert.deepEqual(readSessionClaims(plain ?? undefined), { fid: null, address: null, accountId: ID });

  const wallet = "0x" + "AB".repeat(20);
  const full = mintAccountSession({ accountId: ID, fid: 77, address: wallet });
  assert.deepEqual(readSessionClaims(full ?? undefined), { fid: 77, address: wallet.toLowerCase(), accountId: ID });
});

test("an account session with a malformed id is not minted", () => {
  assert.equal(mintAccountSession({ accountId: "not-a-uuid", fid: null, address: null }), null);
});

test("a tampered account session is refused", () => {
  const v = mintAccountSession({ accountId: ID, fid: null, address: null }) as string;
  const [payload, mac] = v.split(".");
  const other = Buffer.from(JSON.stringify({ uid: "44444444-4444-4444-8444-444444444444", exp: 9e9 })).toString("base64url");
  assert.equal(readSessionClaims(`${other}.${mac}`), null);
  const replacementMac = `${mac[0] === "A" ? "B" : "A"}${mac.slice(1)}`;
  assert.notEqual(replacementMac, mac);
  assert.equal(readSessionClaims(`${payload}.${replacementMac}`), null);
});

test("Farcaster sessions read exactly as before, with no account id", () => {
  assert.deepEqual(readSessionClaims(mintSession(12) ?? undefined), { fid: 12, address: null });
});

test("signed values round-trip, expire, and are never accepted as a session (or back)", () => {
  const v = mintSignedValue({ p: "google", s: "state" }, 60) as string;
  assert.deepEqual(readSignedValue(v), { p: "google", s: "state" });
  assert.equal(readSessionClaims(v), null);
  assert.equal(readSignedValue(mintSession(12) ?? undefined), null);
  assert.equal(readSignedValue(mintSignedValue({ a: 1 }, -1) ?? undefined), null);
  assert.equal(readSignedValue(`${v.split(".")[0]}.forged`), null);
});

test("nothing is minted without the session secret (fails closed)", () => {
  delete process.env.SPARKZ_SESSION_SECRET;
  assert.equal(mintAccountSession({ accountId: ID, fid: null, address: null }), null);
  assert.equal(mintSignedValue({ a: 1 }, 60), null);
  const res = accountSessionValue({ accountId: ID, fid: null, address: null });
  assert.equal(res.ok, false);
  assert.equal(!res.ok && res.status, 503);
});

test("accountSessionValue mints a session while Sparkz is open", () => {
  const res = accountSessionValue({ accountId: ID, fid: null, address: null });
  assert.ok(res.ok);
  assert.equal(readSessionClaims(res.value)?.accountId, ID);
});

test("while the alpha lock is on, an account alone is refused; a linked allowlisted FID gets in", () => {
  assert.equal(isAlphaAllowed({ fid: null, address: null }, true), false);
  assert.equal(isAlphaAllowed({ fid: 19640, address: null }, true), true);
});

test("linkClaimsFrom keeps only well-formed fields", () => {
  assert.deepEqual(linkClaimsFrom({ fid: 5, addr: "0x" + "cd".repeat(20), uid: ID }), {
    fid: 5,
    address: "0x" + "cd".repeat(20),
    accountId: ID,
  });
  assert.equal(linkClaimsFrom({ fid: -1, addr: "nope", uid: "x" }), null);
  assert.equal(linkClaimsFrom(null), null);
  assert.equal(linkClaimsFrom("fid:5"), null);
});

test("sign-in result codes map to plain sentences; unknown values show nothing", () => {
  assert.equal(signInResultMessage("ok"), "You are signed in.");
  assert.equal(signInResultIsError("ok"), false);
  assert.equal(signInResultIsError("taken"), true);
  assert.equal(signInResultMessage("<script>"), null);
  assert.equal(signInResultMessage(null), null);
});
