import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  isFreshAdmin,
  signInChangeClaims,
  mintAddressSession,
  mintNonceCookie,
  mintSession,
  mintSignedValue,
  readNonceCookie,
  readSession,
  readSessionClaims,
  readSignedValue,
  sessionClaims,
  sessionConfigured,
  sessionFid,
} from "./session";
import { ALPHA_LOCK } from "./alpha-access";

// A throwaway test key, 40 characters; never a real secret.
const KEY = "test-only-session-secret-0123456789abcdef";
const ADMIN_FID = 19640; // on the admin list, so the alpha lock lets it through

function withSecret<T>(value: string | undefined, fn: () => T): T {
  const before = process.env.SPARKZ_SESSION_SECRET;
  if (value === undefined) delete process.env.SPARKZ_SESSION_SECRET;
  else process.env.SPARKZ_SESSION_SECRET = value;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.SPARKZ_SESSION_SECRET;
    else process.env.SPARKZ_SESSION_SECRET = before;
  }
}

// Builds a cookie value by hand, the same shape mint() writes, so a test can set exp.
function forge(claims: Record<string, unknown>, key = KEY): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const mac = createHmac("sha256", key).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

const inAnHour = () => Math.floor(Date.now() / 1000) + 3600;

test("no secret, or one shorter than 32 characters, means no session at all", () => {
  for (const value of [undefined, "", "x".repeat(31)]) {
    withSecret(value, () => {
      assert.equal(sessionConfigured(), false);
      assert.equal(mintSession(ADMIN_FID), null);
      assert.equal(mintAddressSession("0x" + "a".repeat(40)), null);
    });
  }
  // A cookie minted under a good key cannot be read once the key is gone.
  const cookie = withSecret(KEY, () => mintSession(ADMIN_FID));
  assert.ok(cookie);
  withSecret(undefined, () => assert.equal(readSession(cookie), null));
});

test("a minted FID session reads back as that FID", () => {
  withSecret(KEY, () => {
    assert.equal(sessionConfigured(), true);
    const cookie = mintSession(ADMIN_FID);
    assert.ok(cookie);
    assert.deepEqual(readSessionClaims(cookie), { fid: ADMIN_FID, address: null });
    assert.equal(readSession(cookie), ADMIN_FID);
  });
});

test("an address session is stored lowercased and carries no FID", () => {
  withSecret(KEY, () => {
    const cookie = mintAddressSession("0xABCDEF0123456789ABCDEF0123456789ABCDEF01");
    assert.deepEqual(readSessionClaims(cookie ?? undefined), {
      fid: null,
      address: "0xabcdef0123456789abcdef0123456789abcdef01",
    });
    assert.equal(readSession(cookie ?? undefined), null);
  });
});

test("a tampered payload, a wrong key or a malformed value is refused", () => {
  withSecret(KEY, () => {
    const cookie = mintSession(ADMIN_FID);
    assert.ok(cookie);
    const [, mac] = cookie.split(".");
    // Same signature, payload swapped to another FID.
    const swapped = Buffer.from(JSON.stringify({ fid: 1, exp: inAnHour() })).toString("base64url");
    assert.equal(readSessionClaims(`${swapped}.${mac}`), null);
    // Signed with a different key.
    assert.equal(readSessionClaims(forge({ fid: ADMIN_FID, exp: inAnHour() }, "another-key-".repeat(4))), null);
    for (const bad of [undefined, "", "nodot", ".", "abc.", ".abc", `${cookie}x`]) {
      assert.equal(readSessionClaims(bad), null, `accepted ${JSON.stringify(bad)}`);
    }
  });
});

test("an expired session, or one with no expiry, is refused", () => {
  withSecret(KEY, () => {
    const past = Math.floor(Date.now() / 1000) - 1;
    assert.equal(readSessionClaims(forge({ fid: ADMIN_FID, exp: past })), null);
    assert.equal(readSessionClaims(forge({ fid: ADMIN_FID })), null);
    assert.equal(readSessionClaims(forge({ fid: ADMIN_FID, exp: String(inAnHour()) })), null);
    assert.equal(readSession(forge({ fid: ADMIN_FID, exp: inAnHour(), iat: Math.floor(Date.now() / 1000) })), ADMIN_FID);
  });
});

test("claims must be a positive whole FID or a well-formed lowercase address", () => {
  withSecret(KEY, () => {
    const exp = inAnHour();
    for (const fid of [0, -5, 1.5, "19640", null]) {
      assert.equal(readSessionClaims(forge({ fid, exp })), null, `accepted fid ${JSON.stringify(fid)}`);
    }
    for (const addr of ["0x123", "0x" + "A".repeat(40), "a".repeat(42)]) {
      assert.equal(readSessionClaims(forge({ addr, exp })), null, `accepted addr ${addr}`);
    }
  });
});

function request(headers: Record<string, string>, cookie?: string): NextRequest {
  const h = new Headers(headers);
  if (cookie) h.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest("https://trysparkz.com/api/me/backings", { headers: h });
}

test("a route sees the session on a same-site request", () => {
  withSecret(KEY, () => {
    const cookie = mintSession(ADMIN_FID) ?? undefined;
    assert.equal(sessionFid(request({}, cookie)), ADMIN_FID);
    assert.equal(sessionFid(request({ origin: "https://trysparkz.com" }, cookie)), ADMIN_FID);
    assert.equal(sessionFid(request({ "sec-fetch-site": "same-origin" }, cookie)), ADMIN_FID);
  });
});

test("a cross-site request is treated as having no session", () => {
  withSecret(KEY, () => {
    const cookie = mintSession(ADMIN_FID) ?? undefined;
    assert.equal(sessionClaims(request({ "sec-fetch-site": "cross-site" }, cookie)), null);
    assert.equal(sessionClaims(request({ origin: "https://evil.example" }, cookie)), null);
  });
});

// Follows the live ALPHA_LOCK setting: locked, an unlisted FID reads as none; open,
// the same valid session reads as that FID. (isAlphaAllowed's own tests cover both.)
test("a valid session for an unlisted FID follows the alpha lock", () => {
  withSecret(KEY, () => {
    const cookie = mintSession(424242) ?? undefined;
    assert.equal(readSession(cookie), 424242); // the cookie itself is valid
    assert.equal(sessionFid(request({}, cookie)), ALPHA_LOCK ? null : 424242);
  });
});

// Everyone stays signed in for 30 days; admin powers last 12 hours from the sign-in
// (security review, 3 Dec 2026; "Why do I never stay signed in on sparkz", 1 Jan 2027).
const ADMIN_WALLET = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";

test("every session is minted for 30 days, and an admin one carries its issue time", () => {
  withSecret(KEY, () => {
    const now = Math.floor(Date.now() / 1000);
    const read = (v: string | null) => JSON.parse(Buffer.from(String(v).split(".")[0], "base64url").toString());
    for (const fid of [ADMIN_FID, 424242]) {
      const left = read(mintSession(fid)).exp - now;
      assert.ok(left > 29 * 24 * 3600 && left <= 30 * 24 * 3600 + 1);
    }
    assert.equal(typeof read(mintSession(ADMIN_FID)).iat, "number");
    assert.equal(read(mintSession(424242)).iat, undefined);
  });
});

test("an admin stays signed in after 12 hours, without the admin powers", () => {
  withSecret(KEY, () => {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + 5 * 24 * 3600;
    const fresh = readSessionClaims(mintSession(ADMIN_FID) ?? undefined);
    assert.equal(fresh?.adminStale, undefined);
    assert.equal(isFreshAdmin(fresh), true);
    assert.equal(isFreshAdmin(readSessionClaims(forge({ fid: ADMIN_FID, exp, iat: now - 11 * 3600 }))), true);

    const old = [
      { fid: ADMIN_FID, exp, iat: now - 13 * 3600 }, // issued 13 hours ago
      { fid: ADMIN_FID, exp }, // from before the rule: no issue time
      { fid: ADMIN_FID, exp, iat: now + 3600 }, // an issue time in the future
      { fid: ADMIN_FID, exp, iat: String(now) }, // not a number
      { addr: ADMIN_WALLET, exp, iat: now - 13 * 3600 }, // the admin wallet too
      { uid: "11111111-2222-3333-4444-555555555555", addr: ADMIN_WALLET, exp, iat: now - 13 * 3600 }, // and an account holding it
    ];
    for (const claims of old) {
      const read = readSessionClaims(forge(claims));
      assert.ok(read, "still signed in");
      assert.equal(read.adminStale, true, JSON.stringify(claims));
      assert.equal(isFreshAdmin(read), false, JSON.stringify(claims));
      // An old admin session may not change how the account signs in.
      assert.equal(signInChangeClaims(request({}, forge(claims))), null);
    }

    // a member is never an admin, and never stale
    const member = readSessionClaims(forge({ fid: 424242, exp }));
    assert.equal(member?.fid, 424242);
    assert.equal(member?.adminStale, undefined);
    assert.equal(isFreshAdmin(member), false);
    assert.equal(isFreshAdmin(null), false);
    assert.equal(signInChangeClaims(request({}, mintSession(ADMIN_FID) ?? undefined))?.fid, ADMIN_FID);
  });
});

// One secret signs three things: the login cookie, the sign-in nonce cookie and the OAuth
// state. Each must be refused when passed off as another, or a leaked nonce or state cookie
// could become a login. The "v:" prefix on signed values is what keeps them apart; this
// test fails if that prefix is ever "simplified" away.
test("a session, a signed value and a nonce cookie are never accepted as each other", () => {
  withSecret(KEY, () => {
    const session = mintSession(ADMIN_FID);
    const signed = mintSignedValue({ fid: ADMIN_FID, exp: inAnHour() }, 600);
    const nonce = mintNonceCookie("abc123nonce");
    assert.ok(session && signed && nonce);
    // each reads back through its own reader
    assert.equal(readSessionClaims(session)?.fid, ADMIN_FID);
    assert.ok(readSignedValue(signed));
    assert.equal(readNonceCookie(nonce), "abc123nonce");
    // a signed value is not a session, a session is not a signed value
    assert.equal(readSessionClaims(signed), null);
    assert.equal(readSignedValue(session), null);
    // a nonce cookie is neither
    assert.equal(readSessionClaims(nonce), null);
    assert.equal(readSignedValue(nonce), null);

    // The shapes alone already differ, so the real test is a payload that fits both
    // readers: only the prefix on the MAC can tell them apart.
    const both = { fid: ADMIN_FID, iat: Math.floor(Date.now() / 1000), d: { fid: ADMIN_FID }, exp: inAnHour() };
    const payload = Buffer.from(JSON.stringify(both)).toString("base64url");
    const asSession = forge(both); // MAC over the bare payload, the way a session is signed
    const asSigned = `${payload}.${createHmac("sha256", KEY).update(`v:${payload}`).digest("base64url")}`;
    assert.equal(readSessionClaims(asSession)?.fid, ADMIN_FID); // control: it is a valid session
    assert.ok(readSignedValue(asSigned)); // control: it is a valid signed value
    assert.equal(readSignedValue(asSession), null);
    assert.equal(readSessionClaims(asSigned), null);
  });
});
