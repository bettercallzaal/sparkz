import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintAddressSession, mintAccountSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { setWeightSourceForTests, WeightUnavailableError, ZorNotConfiguredError } from "@/lib/governance-weight";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const HEARTH = "11111111-1111-4111-8111-111111111111";
const ADMIN_FID = 19640; // in ADMIN_FIDS
const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const Z = "0xcccccccccccccccccccccccccccccccccccccccc"; // holds nothing
const weights: Record<string, { og: number; zor: number }> = { [A]: { og: 1200, zor: 5 }, [B]: { og: 100, zor: 0 }, [Z]: { og: 0, zor: 0 } };
let down = false;
let noZor = false;
const IMAN_FID = 1057869; // in ADMIN_FIDS, not Zaal
let tables: FakeTables;
// The same unique constraints migration 0021 declares, so the database path is exercised.
const UNIQUE = { hearth_votes: [["proposal_id", "voter_id"], ["proposal_id", "wallet"]] };

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  down = false;
  noZor = false;
  tables = { hearths: [{ id: HEARTH, slug: "h", name: "H", metadata: null, owner_fid: null, owner_wallet: null }], hearth_proposals: [], hearth_votes: [] };
  setServiceClientForTests(fakeClient(tables, UNIQUE));
  delete process.env.SPARKZ_VOTE_RECEIPT_SECRET;
  setWeightSourceForTests({
    read: async (w) => {
      if (noZor) throw new ZorNotConfiguredError();
      if (down) throw new WeightUnavailableError("down");
      return weights[w] ?? { og: 0, zor: 0 };
    },
  });
});

const H = { "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" };
function post(path: string, body: unknown, cookie?: string | null) {
  const h = new Headers(H);
  if (cookie) h.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest(`https://trysparkz.com${path}`, { method: "POST", headers: h, body: JSON.stringify(body) });
}
const admin = () => mintSession(ADMIN_FID);
const wallet = (a: string) => mintAddressSession(a);
const prop = async (body: unknown, cookie?: string | null) => (await import("../hearth-proposals/route")).POST(post("/api/hearth-proposals", body, cookie));
const vote = async (body: unknown, cookie?: string | null) => (await import("./route")).POST(post("/api/hearth-votes", body, cookie));
const record = async () => (await import("./route")).GET(new NextRequest(`https://trysparkz.com/api/hearth-votes?hearth_id=${HEARTH}`));

async function openVote(): Promise<string> {
  const r = await prop({ action: "propose", hearth_id: HEARTH }, admin());
  const id = (await r.json()).data.proposal_id as string;
  assert.equal((await prop({ action: "open", proposal_id: id }, admin())).status, 200);
  return id;
}

test("proposing: signed out is 401, a wallet with no OG or ZOR is 403, a holder and an admin can", async () => {
  assert.equal((await prop({ action: "propose", hearth_id: HEARTH })).status, 401);
  assert.equal((await prop({ action: "propose", hearth_id: HEARTH }, wallet(Z))).status, 403);
  assert.equal((await prop({ action: "propose", hearth_id: HEARTH }, mintSession(555))).status, 403); // no wallet
  assert.equal(tables.hearth_proposals.length, 0);
  const ok = await prop({ action: "propose", hearth_id: HEARTH }, wallet(A));
  assert.equal(ok.status, 201);
  assert.equal(tables.hearth_proposals[0].status, "proposed");
  assert.equal((await prop({ action: "propose", hearth_id: HEARTH }, admin())).status, 409); // one live proposal
});

test("only an admin opens voting; it runs 7 days", async () => {
  const r = await prop({ action: "propose", hearth_id: HEARTH }, wallet(A));
  const id = (await r.json()).data.proposal_id;
  assert.equal((await prop({ action: "open", proposal_id: id }, wallet(A))).status, 403);
  assert.equal(tables.hearth_proposals[0].status, "proposed");
  assert.equal((await prop({ action: "open", proposal_id: id }, admin())).status, 200);
  const p = tables.hearth_proposals[0];
  assert.equal(p.status, "voting");
  assert.equal(Date.parse(p.closes_at as string) - Date.parse(p.opens_at as string), 7 * 24 * 3600 * 1000);
});

test("voting: one vote per person, weight read from chain, zero weight and a failed read refused", async () => {
  const id = await openVote();
  assert.equal((await vote({ proposal_id: id, choice: "yes" })).status, 401);
  assert.equal((await vote({ proposal_id: id, choice: "abstain" }, wallet(A))).status, 400);
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(Z))).status, 403);
  down = true;
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 503);
  assert.equal(tables.hearth_votes.length, 0); // a failed read is not a zero vote
  down = false;
  assert.equal((await vote({ proposal_id: id, choice: "yes", og: 999999 }, wallet(A))).status, 400); // weight never from the body
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 201);
  assert.equal((await vote({ proposal_id: id, choice: "no" }, wallet(A))).status, 409);
  assert.equal((await vote({ proposal_id: id, choice: "no" }, wallet(B))).status, 201);
  assert.deepEqual(tables.hearth_votes.map((v) => [v.choice, v.og, v.zor]), [["yes", 1200, 5], ["no", 100, 0]]);
});

test("a balance the count cannot hold exactly is refused with 422 and stored nothing, so the tally never throws", async () => {
  const id = await openVote();
  weights[B] = { og: 2_000_000_000, zor: 0 }; // above MAX_WEIGHT
  const r = await vote({ proposal_id: id, choice: "yes" }, wallet(B));
  assert.equal(r.status, 422);
  assert.equal(tables.hearth_votes.length, 0);
  weights[B] = { og: 100, zor: 0 };
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 201);
  assert.equal((await record()).status, 200); // the public tally still answers
});

test("no vote before voting opens", async () => {
  const r = await prop({ action: "propose", hearth_id: HEARTH }, admin());
  const id = (await r.json()).data.proposal_id;
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 409);
});

test("the public record shows the tally and every ballot, with no address and no identity", async () => {
  const id = await openVote();
  await vote({ proposal_id: id, choice: "yes" }, wallet(A));
  await vote({ proposal_id: id, choice: "no" }, wallet(B));
  const res = await record();
  const text = JSON.stringify(await res.json());
  assert.ok(!text.includes(A) && !text.includes(B) && !text.includes("fid:"));
  assert.ok(JSON.parse(text).data.proposals[0].ballots.every((b: { code: unknown }) => b.code === null)); // no secret set: no codes
  const j = JSON.parse(text).data.proposals[0];
  assert.equal(j.status, "voting");
  assert.equal(j.tally.yes, 1205);
  assert.equal(j.tally.no, 100);
  assert.equal(j.ballots.length, 2);
});

test("when 7 days are up the result is saved once: passed above the floor, not passed below it", async () => {
  const id = await openVote();
  await vote({ proposal_id: id, choice: "yes" }, wallet(A));
  await vote({ proposal_id: id, choice: "no" }, wallet(B));
  tables.hearth_proposals[0].closes_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(B))).status, 409); // closed
  const j = (await (await record()).json()).data.proposals[0];
  assert.equal(j.status, "passed");
  assert.equal(j.result.yes, 1205);
  assert.ok(tables.hearth_proposals[0].decided_at);

  // A second Hearth round: turnout under the 1,000 OG floor does not pass.
  tables.hearth_proposals.length = 0;
  tables.hearth_votes.length = 0;
  const id2 = await openVote();
  await vote({ proposal_id: id2, choice: "yes" }, wallet(B));
  tables.hearth_proposals[0].closes_at = new Date(Date.now() - 1000).toISOString();
  const j2 = (await (await record()).json()).data.proposals[0];
  assert.equal(j2.status, "not_passed");
  assert.equal(j2.result.floorMet, false);
});

test("the pilot veto is admin only, needs a reason, and is public", async () => {
  const id = await openVote();
  assert.equal((await prop({ action: "veto", proposal_id: id, reason: "not ready yet" }, wallet(A))).status, 403);
  assert.equal((await prop({ action: "veto", proposal_id: id, reason: "" }, admin())).status, 400);
  assert.equal(tables.hearth_proposals[0].status, "voting");
  assert.equal((await prop({ action: "veto", proposal_id: id, reason: "Repo is not public yet" }, admin())).status, 200);
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 409);
  const j = (await (await record()).json()).data.proposals[0];
  assert.equal(j.status, "vetoed");
  assert.equal(j.veto_reason, "Repo is not public yet");
  assert.equal((await prop({ action: "veto", proposal_id: id, reason: "again please" }, admin())).status, 409);
});

test("the pilot veto is Zaal's alone: an admin who is not Zaal is refused, but can still open voting", async () => {
  const r = await prop({ action: "propose", hearth_id: HEARTH }, mintSession(IMAN_FID));
  const id = (await r.json()).data.proposal_id;
  assert.equal((await prop({ action: "open", proposal_id: id }, mintSession(IMAN_FID))).status, 200);
  const res = await prop({ action: "veto", proposal_id: id, reason: "Not my call to make" }, mintSession(IMAN_FID));
  assert.equal(res.status, 403);
  assert.equal(tables.hearth_proposals[0].status, "voting");
  assert.equal(tables.hearth_proposals[0].veto_reason ?? null, null);
  assert.equal((await prop({ action: "veto", proposal_id: id, reason: "Zaal's own veto" }, admin())).status, 200);
});

test("ZOR not configured: voting can be opened, casting says so plainly and stores nothing", async () => {
  const id = await openVote(); // opening reads no weight
  noZor = true;
  const res = await vote({ proposal_id: id, choice: "yes" }, wallet(A));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "ZOR weight source not configured");
  assert.equal(tables.hearth_votes.length, 0);
  const p = await prop({ action: "propose", hearth_id: HEARTH }, wallet(A));
  assert.equal(p.status, 503); // a holder cannot be judged without the ZOR source
  noZor = false;
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 201);
});

test("with the receipt secret set the voter gets a code, and the public record shows it only as a code", async () => {
  process.env.SPARKZ_VOTE_RECEIPT_SECRET = "test-only-receipt-secret-0123456789";
  const id = await openVote();
  const res = await vote({ proposal_id: id, choice: "yes" }, wallet(A));
  const receipt = (await res.json()).data.receipt as string;
  assert.match(receipt, /^[0-9a-f]{10}$/);
  const text = JSON.stringify(await (await record()).json());
  assert.ok(text.includes(receipt));
  assert.ok(!text.includes(A));
  const mine = JSON.parse(text).data.proposals[0].ballots[0];
  assert.deepEqual(mine, { code: receipt, choice: "yes" }); // no per-ballot weight: an exact OG and ZOR pair would match one wallet (ORD-2054)
});

test("race: two votes from one voter at once, the second is stopped by the database unique key", async () => {
  const id = await openVote();
  const [r1, r2] = await Promise.all([vote({ proposal_id: id, choice: "yes" }, wallet(A)), vote({ proposal_id: id, choice: "no" }, wallet(A))]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
  assert.equal(tables.hearth_votes.length, 1);
});

test("one wallet behind two identities cannot vote twice: the database unique wallet key stops it", async () => {
  const id = await openVote();
  assert.equal((await vote({ proposal_id: id, choice: "yes" }, wallet(A))).status, 201);
  const acct = mintAccountSession({ accountId: "33333333-3333-4333-8333-333333333333", fid: 777, address: A });
  const res = await vote({ proposal_id: id, choice: "no" }, acct); // voter_id fid:777, same wallet
  assert.equal(res.status, 409);
  assert.equal(tables.hearth_votes.length, 1);
});

test("the fake enforces the unique keys itself (23505), not only the app pre-check", async () => {
  const sb = fakeClient({ hearth_votes: [] }, UNIQUE);
  const row = { proposal_id: "p", voter_id: "fid:1", wallet: A, choice: "yes" };
  assert.equal((await sb.from("hearth_votes").insert(row)).error, null);
  assert.equal((await sb.from("hearth_votes").insert({ ...row })).error?.code, "23505");
  assert.equal((await sb.from("hearth_votes").insert({ ...row, voter_id: "fid:2" })).error?.code, "23505"); // same wallet
});
