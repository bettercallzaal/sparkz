import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicRecord } from "@/lib/hearth-vote-store";

// A tiny fake of the two tables publicRecord reads. Any filter chain ends in the same rows.
function fakeSb(): SupabaseClient {
  const proposal = {
    id: "p1", hearth_id: "h1", status: "voting", opens_at: null, closes_at: "2999-01-01T00:00:00Z",
    decided_at: null, turnout_floor: 1000, veto_reason: null, result: null, created_at: "2026-01-01T00:00:00Z",
  };
  const votes = [
    { voter_id: "v1", choice: "yes", og: "600.123456", zor: "10.5" },
    { voter_id: "v2", choice: "no", og: "200", zor: "0" },
    { voter_id: "v3", choice: "yes", og: "300.5", zor: "7" },
  ];
  const chain = (rows: unknown[]) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order"]) q[m] = () => q;
    q.then = (res: (v: unknown) => unknown) => res({ data: rows, error: null });
    q.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
    return q;
  };
  return { from: (t: string) => chain(t === "hearth_proposals" ? [proposal] : votes) } as unknown as SupabaseClient;
}

test("public ballots carry a code and a choice, never an og or zor weight, and the totals still add up", async () => {
  const [rec] = await publicRecord(fakeSb(), "h1", new Date("2026-06-01T00:00:00Z"));
  assert.equal(rec.ballots.length, 3);
  for (const b of rec.ballots) {
    assert.deepEqual(Object.keys(b).sort(), ["choice", "code"]);
    assert.ok(!("og" in b) && !("zor" in b));
  }
  assert.deepEqual(rec.ballots.map((b) => b.choice), ["yes", "no", "yes"]);
  assert.equal(rec.tally.voters, 3);
  assert.equal(rec.tally.voters, rec.ballots.length);
  assert.ok(rec.tally.yes > 0 && rec.tally.no > 0);
  assert.ok(Math.abs(rec.tally.ogTurnout - 1100.623456) < 1e-6);
});
