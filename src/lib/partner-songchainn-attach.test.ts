import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { handleAttach } from "./partner-songchainn-attach";
import { PARTNER_TOKEN_HEADER } from "./partner-songchainn";
import { tokenAttachProblem, type LaunchFacts } from "./partner-songchainn-token";

// Throwaway test values; never real credentials.
const TOKEN = "test-only-songchainn-partner-token-0123456789abcdef";
const OWNER = "0x736c327b72adf696ed4ec5d584dbb262aaffe639";
const COIN = "0x11b180Baad67d7B649D2d3D4AceB3D3F2A2bccCc";
const OTHER = "0x2222222222222222222222222222222222222222";

type Row = { id: string; slug: string; owner_wallet: string | null; economic_config: Record<string, unknown> | null };

// A stand-in for the two queries the handler makes: read the artist's Hearth, then update
// it only while its token is still empty.
function fakeDb(row: Row | null) {
  const writes: Record<string, unknown>[] = [];
  const client = {
    from() {
      let patch: Record<string, unknown> | null = null;
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        update: (p: Record<string, unknown>) => {
          patch = p;
          return chain;
        },
        maybeSingle: async () => {
          if (patch) {
            const empty = !row?.economic_config?.token_address;
            if (row && empty) {
              writes.push(patch);
              row.economic_config = patch.economic_config as Record<string, unknown>;
              return { data: { id: row.id }, error: null };
            }
            return { data: null, error: null };
          }
          return { data: row ? { ...row } : null, error: null };
        },
      };
      return chain;
    },
  };
  return { client: client as never, writes };
}

const req = (body: unknown, token = TOKEN) =>
  new NextRequest("https://trysparkz.com/api/partners/songchainn/token", {
    method: "POST",
    headers: new Headers({ "content-type": "application/json", [PARTNER_TOKEN_HEADER]: token }),
    body: JSON.stringify(body),
  });

const launch = (creator: string | null, isLaunch = true) => async (): Promise<LaunchFacts> => ({ isLaunch, creator: creator as never });

async function withToken(fn: () => Promise<void>) {
  const before = process.env.SPARKZ_SONGCHAINN_TOKEN;
  process.env.SPARKZ_SONGCHAINN_TOKEN = TOKEN;
  try {
    await fn();
  } finally {
    if (before === undefined) delete process.env.SPARKZ_SONGCHAINN_TOKEN;
    else process.env.SPARKZ_SONGCHAINN_TOKEN = before;
  }
}

test("attach problem: only a V5 launch whose creator owns the Hearth passes", () => {
  assert.equal(tokenAttachProblem({ isLaunch: true, creator: OWNER.toUpperCase().replace("0X", "0x") as never }, OWNER), null);
  assert.ok(tokenAttachProblem({ isLaunch: false, creator: null }, OWNER));
  assert.ok(tokenAttachProblem({ isLaunch: true, creator: OTHER as never }, OWNER));
  assert.ok(tokenAttachProblem({ isLaunch: true, creator: OWNER as never }, null));
});

test("attaches the artist's own V5 token to its empty Hearth", async () => {
  await withToken(async () => {
    const db = fakeDb({ id: "h1", slug: "7roo7h", owner_wallet: OWNER, economic_config: { other: 1 } });
    const res = await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN }), launch(OWNER), db.client);
    assert.equal(res.status, 200);
    const out = await res.json();
    assert.equal(out.data?.attached ?? out.attached, true);
    assert.equal(db.writes.length, 1);
    const econ = db.writes[0].economic_config as Record<string, unknown>;
    assert.equal(econ.token_address, COIN);
    assert.equal(econ.other, 1, "keeps the rest of economic_config");
  });
});

test("refuses a token whose creator is not the Hearth owner, or not a V5 launch", async () => {
  await withToken(async () => {
    for (const read of [launch(OTHER), launch(null, false)]) {
      const db = fakeDb({ id: "h1", slug: "7roo7h", owner_wallet: OWNER, economic_config: {} });
      const res = await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN }), read, db.client);
      assert.equal(res.status, 422);
      assert.equal(db.writes.length, 0);
    }
  });
});

test("never replaces a token already on the Hearth; the same one again is ok", async () => {
  await withToken(async () => {
    const other = fakeDb({ id: "h1", slug: "7roo7h", owner_wallet: OWNER, economic_config: { token_address: OTHER } });
    const res = await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN }), launch(OWNER), other.client);
    assert.equal(res.status, 409);
    assert.equal(other.writes.length, 0);

    const same = fakeDb({ id: "h1", slug: "7roo7h", owner_wallet: OWNER, economic_config: { token_address: COIN } });
    const again = await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN }), launch(OWNER), same.client);
    assert.equal(again.status, 200);
    assert.equal(same.writes.length, 0);
  });
});

test("no partner token, no SONGCHAINN Hearth, or a bad body is refused before any write", async () => {
  await withToken(async () => {
    const db = fakeDb({ id: "h1", slug: "7roo7h", owner_wallet: OWNER, economic_config: {} });
    assert.equal((await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN }, "wrong-token-0123456789abcdef0123456789"), launch(OWNER), db.client)).status, 401);
    assert.equal((await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN }), launch(OWNER), fakeDb(null).client)).status, 404);
    assert.equal((await handleAttach(req({ artist_id: "7ROO7H", token_address: "nope" }), launch(OWNER), db.client)).status, 400);
    assert.equal((await handleAttach(req({ artist_id: "7ROO7H", token_address: COIN, hearth_id: "x" }), launch(OWNER), db.client)).status, 400);
    assert.equal(db.writes.length, 0);
  });
});
