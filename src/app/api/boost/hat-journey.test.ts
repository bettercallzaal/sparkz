import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAccountSession, readSessionClaims, type SessionClaims } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { linkTo, signInWith, type AccountView } from "@/lib/accounts";
import { boosterId, boosterIds, viewerBoosted } from "@/lib/boost-state";
import { viewerIdentity } from "@/lib/moderation";

// ORD-1703 / ORD-1736 item 2: the one-identity hat journey. Someone signs in with a
// social account, boosts a Hearth, links a wallet, claims that Hearth's hat, closes the
// tab, comes back, and comments. Their boost must still be theirs the whole way.
//
// REAL here: the account tables (signInWith, linkTo), the session cookie (mint and read),
// POST /api/boost, boosterId, viewerBoosted and viewerIdentity, all on the in-memory
// database.
// MOCKED here, because they need a live provider, a chain or code that does not exist yet:
//   - the Google sign-in proof (the verified subject is passed straight to signInWith)
//   - the wallet signature (SIWE): the verified address is passed straight to linkTo
//   - the onchain hat claim and the wearer read: a Set of wearer addresses stands in for
//     claimHat and isWearer (src/lib/hats.ts)
//   - the per-IP rate-limit count (a head count the in-memory database cannot answer): it reads
//     0, so the limit never trips
//   - the comment box and its gate: comments are not built (ORD-1703 PR c), so the comment
//     step checks only the identity a comment would be posted under and the hat wearer
//     lookup by the linked wallet.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER_HEARTH = "22222222-2222-4222-8222-222222222222";
const WALLET = "0x" + "ab".repeat(20);

let tables: FakeTables;

// The in-memory database cannot run the rate limit's head count; answer it with 0 and pass
// everything else through to the real fake client.
function withZeroRateCount(base: ReturnType<typeof fakeClient>) {
  const chain = (): Record<string, unknown> => {
    const c: Record<string, unknown> = {};
    for (const m of ["eq", "filter", "gte"]) c[m] = () => c;
    c.then = (res: (v: unknown) => unknown) => Promise.resolve({ count: 0, error: null }).then(res);
    return c;
  };
  return {
    ...base,
    from(table: string) {
      const q = base.from(table) as unknown as Record<string, (...a: unknown[]) => unknown>;
      return new Proxy(q, {
        get(t, p) {
          if (p === "select") return (cols: string, opts?: { head?: boolean }) => (opts?.head ? chain() : t.select(cols, opts));
          const v = t[p as string];
          return typeof v === "function" ? v.bind(t) : v;
        },
      });
    },
  } as unknown as ReturnType<typeof fakeClient>;
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    accounts: [],
    account_identities: [],
    hearths: [
      { id: HEARTH, slug: "h", name: "H" },
      { id: OTHER_HEARTH, slug: "o", name: "O" },
    ],
    hearth_backers: [],
  };
  setServiceClientForTests(withZeroRateCount(fakeClient(tables)));
});
afterEach(() => setServiceClientForTests(null));

// A fresh request carrying the cookie a given account view would be signed in with.
function cookieFor(view: AccountView): string {
  const v = mintAccountSession(view);
  assert.ok(v, "session minted");
  return `${SESSION_COOKIE}=${v}`;
}

function boostReq(cookie: string, hearthId = HEARTH) {
  return new NextRequest("https://trysparkz.com/api/boost", {
    method: "POST",
    headers: new Headers({
      "content-type": "application/json",
      origin: "https://trysparkz.com",
      "sec-fetch-site": "same-origin",
      cookie,
    }),
    body: JSON.stringify({ hearth_id: hearthId }),
  });
}

function claimsOf(cookie: string): SessionClaims {
  const claims = readSessionClaims(cookie.slice(SESSION_COOKIE.length + 1));
  assert.ok(claims, "cookie reads back");
  return claims;
}

// Mock chain: addresses that wear this Hearth's hat.
const wearers = new Set<string>();
const wearsHat = (claims: SessionClaims) => !!claims.address && wearers.has(claims.address);

test("social sign-in, boost, link wallet, claim hat, come back, comment: the boost is still there", async () => {
  const { POST } = await import("./route");
  wearers.clear();

  // 1. Sign in with Google (proof mocked). No FID, no wallet yet.
  const first = await signInWith("google", "g-journey-1");
  assert.equal(first.address, null);
  let cookie = cookieFor(first);

  // 2. Boost the Hearth. One ledger row, under this account.
  const boosted = await POST(boostReq(cookie));
  assert.equal(boosted.status, 201);
  assert.equal(tables.hearth_backers.length, 1);
  assert.equal(viewerBoosted(tables.hearth_backers as { kind: string; backer_id: string }[], claimsOf(cookie)), true);

  // 3. Link a wallet to the same account (signature mocked) and take the new session.
  const linked = await linkTo(claimsOf(cookie), "wallet", WALLET);
  assert.ok(linked && linked.ok);
  assert.equal(linked.account.accountId, first.accountId);
  assert.equal(linked.account.address, WALLET);
  cookie = cookieFor(linked.account);

  // 4. Claim that Hearth's hat from the linked wallet (chain mocked).
  assert.equal(wearsHat(claimsOf(cookie)), false);
  wearers.add(WALLET);
  assert.equal(wearsHat(claimsOf(cookie)), true);

  // 5. Come back later: sign in with Google again, a brand new session.
  const back = await signInWith("google", "g-journey-1");
  assert.equal(back.accountId, first.accountId);
  const backCookie = cookieFor(back);
  const backClaims = claimsOf(backCookie);

  // 6. Comment: the commenter is the same person and wears the hat (comment box mocked).
  assert.equal(wearsHat(backClaims), true);
  assert.ok(viewerIdentity(backClaims));

  // 7. The boost is still there: the Hearth still shows this person as a backer, and a
  //    second tap is a dedupe, not a second row.
  assert.equal(viewerBoosted(tables.hearth_backers as { kind: string; backer_id: string }[], backClaims), true);
  const again = await POST(boostReq(backCookie));
  assert.equal((await again.json()).data.deduped, true);
  assert.equal(tables.hearth_backers.length, 1);
});

test("the hat is per Hearth: a boost on one Hearth does not count on another, and no wallet means no hat", async () => {
  const { POST } = await import("./route");
  wearers.clear();
  const acct = await signInWith("google", "g-journey-2");
  const cookie = cookieFor(acct);
  assert.equal((await POST(boostReq(cookie))).status, 201);
  const claims = claimsOf(cookie);
  const backers = tables.hearth_backers as { kind: string; backer_id: string; hearth_id: string }[];
  assert.equal(viewerBoosted(backers.filter((b) => b.hearth_id === HEARTH), claims), true);
  assert.equal(viewerBoosted(backers.filter((b) => b.hearth_id === OTHER_HEARTH), claims), false);
  assert.equal(wearsHat(claims), false); // signed in with no wallet: fails closed
});

test("linking a wallet changes the key new boosts use, but the old boost is still found under it", async () => {
  const acct = await signInWith("google", "g-journey-3");
  const before = claimsOf(cookieFor(acct));
  const linked = await linkTo(before, "wallet", WALLET);
  assert.ok(linked && linked.ok);
  const after = claimsOf(cookieFor(linked.account));
  assert.equal(boosterId(before), `acct:${acct.accountId}`);
  assert.equal(boosterId(after), WALLET); // the write key moves to the wallet...
  assert.ok(boosterIds(after).includes(`acct:${acct.accountId}`)); // ...the old key is still read
});
