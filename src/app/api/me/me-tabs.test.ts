import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { setBaseClientForTests } from "@/lib/poidh/client";

// /api/me/hearths and /api/me/sparkz back the My Hearths and My Sparkz tabs. Signed out
// is a plain 401 (the page shows a sign-in prompt); signed in lists only the session
// person's own rows.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ME = 501;
const OTHER = 777;

let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [
      { id: "h-mine", slug: "mine", name: "Mine", type: "creator", status: "spark", owner_fid: ME, metadata: {}, created_at: "2026-11-01" },
      { id: "h-theirs", slug: "theirs", name: "Theirs", type: "oss", status: "spark", owner_fid: OTHER, metadata: {}, created_at: "2026-11-02" },
    ],
    hearth_backers: [
      { hearth_id: "h-theirs", backer_id: `fid:${ME}`, kind: "boost", created_at: "2026-11-10" },
      { hearth_id: "h-mine", backer_id: `fid:${OTHER}`, kind: "boost", created_at: "2026-11-11" },
    ],
    sparks: [
      { id: "s-mine", hearth_id: "h-mine", kind: "event", title: "My event", created_by_fid: ME, created_at: "2026-11-12" },
      { id: "s-theirs", hearth_id: "h-theirs", kind: "moment", title: "Their moment", created_by_fid: OTHER, created_at: "2026-11-13" },
    ],
    hearth_bounties: [
      { id: "b-mine", hearth_id: "h-mine", bounty_id: 7, created_at: "2026-11-14" },
      { id: "b-theirs", hearth_id: "h-theirs", bounty_id: 8, created_at: "2026-11-15" },
    ],
    team_signups: [],
  };
  setServiceClientForTests(fakeClient(tables));
  setBaseClientForTests(fakeBase);
});

// A fake Base client for /api/me/sparkz's poidh reads, so no test touches the network.
// On-chain bounty 7 is open with one claim; any other id is past the end (null).
const ZERO = "0x0000000000000000000000000000000000000000";
const ISSUER = "0x1111111111111111111111111111111111111111";
const fakeBase = {
  async readContract({ functionName }: { functionName: string }) {
    switch (functionName) {
      case "getBountiesLength":
        return 8n;
      case "bounties":
        return [7n, ISSUER, "Fix the docs", "desc", 1n, ZERO, 1_764_000_000n, 0n];
      case "bountyCurrentVotingClaim":
        return 0n;
      case "bountyVotingTracker":
        return [0n, 0n, 0n];
      case "getParticipantsPaged":
        return [[ISSUER], [1n]];
      default:
        throw new Error(`unexpected read ${functionName}`);
    }
  },
  // One claim (id 1) on the bounty: bountyClaims index 0 exists, every later index is past the end.
  async multicall({ contracts, allowFailure }: { contracts: { functionName: string; args: readonly bigint[] }[]; allowFailure: boolean }) {
    return contracts.map((c) => {
      if (c.functionName === "bountyClaims") {
        return c.args[1] === 0n ? { status: "success", result: 1n } : { status: "failure", error: new Error("out of bounds") };
      }
      const row = [1n, "0x2222222222222222222222222222222222222222", 7n, ISSUER, "done", "", 1n, false];
      return allowFailure ? { status: "success", result: row } : row;
    });
  },
};

function req(path: string, fid?: number) {
  const h = new Headers();
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com${path}`, { headers: h });
}

test("signed out: My Hearths is a 401 with a plain sign-in message", async () => {
  const { GET } = await import("./hearths/route");
  const res = await GET(req("/api/me/hearths"));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, "Sign in to see your Hearths");
});

test("signed out: My Sparkz is a 401 with a plain sign-in message", async () => {
  const { GET } = await import("./sparkz/route");
  const res = await GET(req("/api/me/sparkz"));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, "Sign in to see your Sparkz");
});

test("My Hearths lists the Hearth I own and the one I boosted", async () => {
  const { GET } = await import("./hearths/route");
  const res = await GET(req("/api/me/hearths", ME));
  assert.equal(res.status, 200);
  const rows = (await res.json()).data as { slug: string; roles: string[] }[];
  assert.deepEqual(rows.map((r) => [r.slug, r.roles]), [
    ["mine", ["owner"]],
    ["theirs", ["backer"]],
  ]);
});

test("My Sparkz lists my Spark, my bounty and my boost, each with its Hearth", async () => {
  const { GET } = await import("./sparkz/route");
  const res = await GET(req("/api/me/sparkz", ME));
  assert.equal(res.status, 200);
  const rows = (await res.json()).data as { key: string; hearth: { slug: string } }[];
  assert.deepEqual(rows.map((r) => [r.key, r.hearth.slug]), [
    ["bounty:b-mine", "mine"],
    ["spark:s-mine", "mine"],
    ["boost:h-theirs", "theirs"],
  ]);
});

test("red control: another person's Sparks, bounties and boosts never show in mine", async () => {
  const { GET } = await import("./sparkz/route");
  const rows = (await (await GET(req("/api/me/sparkz", ME))).json()).data as { key: string }[];
  const keys = rows.map((r) => r.key);
  assert.ok(!keys.includes("spark:s-theirs"));
  assert.ok(!keys.includes("bounty:b-theirs"));
  assert.ok(!keys.includes("boost:h-mine"), "OTHER's boost of my Hearth is not my Spark");
  // And the other person sees their own, not mine.
  const theirs = (await (await GET(req("/api/me/sparkz", OTHER))).json()).data as { key: string }[];
  assert.deepEqual(theirs.map((r) => r.key).sort(), ["boost:h-mine", "bounty:b-theirs", "spark:s-theirs"]);
});

test("My Sparkz: a bounty row carries its poidh status and claim count, read from Base", async () => {
  const { GET } = await import("./sparkz/route");
  const rows = (await (await GET(req("/api/me/sparkz", ME))).json()).data as {
    key: string; title: string; bounty?: { state: string; claims: number | null; url: string };
  }[];
  const b = rows.find((r) => r.key === "bounty:b-mine");
  assert.ok(b?.bounty);
  assert.equal(b.title, "Fix the docs");
  assert.deepEqual(b.bounty, { state: "open", claims: 1, poidhId: "993", url: "https://poidh.xyz/base/bounty/993" });
});

test("My Sparkz: ?kind= filters on the server and meta.counts counts every kind", async () => {
  const { GET } = await import("./sparkz/route");
  const j = await (await GET(req("/api/me/sparkz?kind=boost", ME))).json();
  assert.deepEqual((j.data as { key: string }[]).map((r) => r.key), ["boost:h-theirs"]);
  assert.deepEqual(j.meta.counts, { all: 3, bounty: 1, boost: 1, event: 1, token: 0, nft: 0, moment: 0 });
  assert.deepEqual(j.meta.query, { kind: "boost", sort: "newest" });
});

test("red control: an unknown ?kind= or ?sort= is a 400, not an empty list", async () => {
  const { GET } = await import("./sparkz/route");
  assert.equal((await GET(req("/api/me/sparkz?kind=coins", ME))).status, 400);
  assert.equal((await GET(req("/api/me/sparkz?sort=price", ME))).status, 400);
});

test("a failed Base read degrades the bounty to unknown, never fails the list", async () => {
  setBaseClientForTests({
    async readContract() {
      throw new Error("rpc down");
    },
  });
  const { GET } = await import("./sparkz/route");
  // bounty_id 9 is uncached in this process, so the failing client is really asked.
  tables.hearth_bounties = [{ id: "b-new", hearth_id: "h-mine", bounty_id: 9, created_at: "2026-11-16" }];
  const res = await GET(req("/api/me/sparkz?kind=bounty", ME));
  assert.equal(res.status, 200);
  const rows = (await res.json()).data as { bounty?: { state: string; claims: number | null } }[];
  assert.deepEqual(rows.map((r) => [r.bounty?.state, r.bounty?.claims]), [["unknown", null]]);
});
