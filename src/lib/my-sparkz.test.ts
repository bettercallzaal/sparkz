import { test } from "node:test";
import assert from "node:assert/strict";
import { assembleMyHearths, assembleMySparkz, bountyOpenState, type HearthRow } from "./my-sparkz";

const A: HearthRow = { id: "a", slug: "alpha", name: "Alpha", type: "creator", status: "spark", created_at: "2026-11-01" };
const B: HearthRow = { id: "b", slug: "beta", name: "Beta", type: "oss", status: "spark", created_at: "2026-11-02" };
const ZABAL: HearthRow = { id: "z", slug: "zabal", name: "ZABAL", type: "culture", status: "tokenized", created_at: "2026-10-01" };

test("My Hearths: owned first, then contributed, roles merged per Hearth", () => {
  const out = assembleMyHearths({
    owned: [A],
    backings: [
      { hearth_id: "b", created_at: "2026-11-10" },
      { hearth_id: "a", created_at: "2026-11-11" },
    ],
    team: [{ hearth_id: "b", created_at: "2026-11-12" }],
    hearths: [B],
  });
  assert.deepEqual(out.map((h) => [h.slug, h.roles]), [
    ["alpha", ["owner", "backer"]],
    ["beta", ["backer", "team"]],
  ]);
});

test("red control: a contribution to a Hearth that is not public is dropped", () => {
  const out = assembleMyHearths({ owned: [], backings: [{ hearth_id: "hidden", created_at: "2026-11-10" }], team: [], hearths: [] });
  assert.deepEqual(out, []);
});

test("My Sparkz: each Spark comes with the Hearth it lives in, newest first", () => {
  const out = assembleMySparkz({
    owned: [A, ZABAL],
    sparks: [{ id: "s1", hearth_id: "a", kind: "event", title: "Launch night", created_at: "2026-11-20" }],
    bounties: [{ id: "hb1", hearth_id: "a", bounty_id: 42, created_at: "2026-11-21" }],
    boosts: [{ hearth_id: "b", created_at: "2026-11-22" }],
    hearths: [B],
  });
  assert.deepEqual(
    out.map((s) => [s.kind, s.role, s.title, s.hearth.name, s.hearth.href]),
    [
      // A boost row is titled by its Hearth, not "You boosted Beta in Beta".
      ["boost", "boosted", "Beta", "Beta", "/c/beta"],
      // on-chain id 42 is poidh.xyz bounty #1028 (42 + 986): the label uses the poidh URL id.
      ["bounty", "posted", "poidh bounty #1028", "Alpha", "/c/alpha"],
      ["event", "started", "Launch night", "Alpha", "/c/alpha"],
      ["token", "launched", "ZABAL collectible", "ZABAL", "/c/zabal"],
    ],
  );
});

test("red control: a Hearth the person owns is not itself a Spark (the code's old 'spark' word)", () => {
  // Alpha has hearths.status 'spark' and no token Spark: it must not show as a Spark.
  const out = assembleMySparkz({ owned: [A], sparks: [], bounties: [], boosts: [], hearths: [] });
  assert.deepEqual(out, []);
});

test("red control: a Spark or boost on a Hearth that is not public is dropped", () => {
  const out = assembleMySparkz({
    owned: [],
    sparks: [{ id: "s1", hearth_id: "hidden", kind: "moment", title: "x", created_at: "2026-11-20" }],
    bounties: [],
    boosts: [{ hearth_id: "hidden", created_at: "2026-11-20" }],
    hearths: [],
  });
  assert.deepEqual(out, []);
});

test("one boost entry per Hearth", () => {
  const out = assembleMySparkz({
    owned: [],
    sparks: [],
    bounties: [],
    boosts: [
      { hearth_id: "b", created_at: "2026-11-01" },
      { hearth_id: "b", created_at: "2026-11-05" },
    ],
    hearths: [B],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].at, "2026-11-05");
});

test("boosts are grouped: one row per Hearth with the count and the newest date", () => {
  const out = assembleMySparkz({
    owned: [],
    sparks: [],
    bounties: [],
    boosts: [
      { hearth_id: "b", created_at: "2026-11-01" },
      { hearth_id: "a", created_at: "2026-11-03" },
      { hearth_id: "b", created_at: "2026-11-05" },
    ],
    hearths: [A, B],
  });
  assert.deepEqual(out.map((s) => [s.key, s.boosts, s.at]), [
    ["boost:b", 2, "2026-11-05"],
    ["boost:a", 1, "2026-11-03"],
  ]);
});

test("every row carries its Hearth logo when the Hearth has one, else null", () => {
  const withLogo: HearthRow = { ...B, metadata: { image: "https://example.com/beta.png" } };
  const out = assembleMySparkz({
    owned: [A],
    sparks: [{ id: "s1", hearth_id: "a", kind: "moment", title: "m", status: "live", created_at: "2026-11-20" }],
    bounties: [],
    boosts: [{ hearth_id: "b", created_at: "2026-11-22" }],
    hearths: [withLogo],
  });
  assert.deepEqual(out.map((s) => [s.key, s.hearth.logo]), [
    ["boost:b", "https://example.com/beta.png"],
    ["spark:s1", null],
  ]);
  assert.equal(out[1].status, "live");
});

test("bounty status: poidh's five states fold to open or closed, a missing read is unknown", () => {
  assert.equal(bountyOpenState("open"), "open");
  assert.equal(bountyOpenState("voting"), "open");
  assert.equal(bountyOpenState("vote_ended"), "open");
  assert.equal(bountyOpenState("accepted"), "closed");
  assert.equal(bountyOpenState("cancelled"), "closed");
  assert.equal(bountyOpenState(null), "unknown");
  assert.equal(bountyOpenState(undefined), "unknown");
});

test("a bounty row uses the on-chain name, claims and the poidh link; no read means unknown, not open", () => {
  const out = assembleMySparkz({
    owned: [A],
    sparks: [],
    bounties: [
      { id: "hb1", hearth_id: "a", bounty_id: 42, created_at: "2026-11-21", chain: { name: "Design the logo", status: "accepted", claims: 3 } },
      { id: "hb2", hearth_id: "a", bounty_id: 43, created_at: "2026-11-20", chain: null },
    ],
    boosts: [],
    hearths: [],
  });
  assert.deepEqual(out.map((s) => [s.title, s.bounty]), [
    ["Design the logo", { state: "closed", claims: 3, poidhId: "1028", url: "https://poidh.xyz/base/bounty/1028" }],
    ["poidh bounty #1029", { state: "unknown", claims: null, poidhId: "1029", url: "https://poidh.xyz/base/bounty/1029" }],
  ]);
});
