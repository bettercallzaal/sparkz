import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { MySpark } from "./my-sparkz";
import {
  MY_SPARKZ_FILTERS,
  countMySparkz,
  emptyStateFor,
  filterAndSortMySparkz,
  formatSparkDate,
  mySparkzHref,
  mySparkzQueryOrDefault,
  nextAction,
  parseMySparkzQuery,
  rowDetail,
} from "./my-sparkz-view";

const hearth = (slug: string, name: string) => ({ slug, name, href: `/c/${slug}`, logo: null });

const ROWS: MySpark[] = [
  { key: "boost:z", kind: "boost", role: "boosted", title: "Zoostr", hearth: hearth("zoostr", "Zoostr"), at: "2026-11-25", boosts: 1 },
  {
    key: "bounty:1", kind: "bounty", role: "posted", title: "Design the logo", hearth: hearth("alpha", "Alpha"), at: "2026-11-24",
    bounty: { state: "open", claims: 2, poidhId: "1028", url: "https://poidh.xyz/base/bounty/1028" },
  },
  { key: "spark:e", kind: "event", role: "started", title: "Launch night", hearth: hearth("beta", "Beta"), at: "2026-11-23", status: "live" },
  { key: "spark:m", kind: "moment", role: "started", title: "First cut", hearth: hearth("alpha", "Alpha"), at: "2026-11-22", status: "ended" },
  { key: "token:z", kind: "token", role: "launched", title: "ZABAL token", hearth: hearth("zabal", "ZABAL"), at: "2026-10-01" },
];

describe("query params", () => {
  test("defaults to All, Newest", () => {
    assert.deepEqual(mySparkzQueryOrDefault({}), { kind: "all", sort: "newest" });
  });

  test("reads a valid kind and sort, first value of a repeated param", () => {
    assert.deepEqual(mySparkzQueryOrDefault({ kind: ["bounty", "boost"], sort: "hearth" }), { kind: "bounty", sort: "hearth" });
  });

  test("red control: an unknown kind or sort fails Zod, and the page falls back to defaults", () => {
    assert.equal(parseMySparkzQuery({ kind: "coins" }).success, false);
    assert.equal(parseMySparkzQuery({ sort: "price" }).success, false);
    assert.deepEqual(mySparkzQueryOrDefault({ kind: "coins", sort: "hearth" }), { kind: "all", sort: "newest" });
  });

  test("links leave defaults out so the plain tab URL stays plain", () => {
    assert.equal(mySparkzHref({ kind: "all", sort: "newest" }), "/my-sparkz");
    assert.equal(mySparkzHref({ kind: "nft", sort: "newest" }), "/my-sparkz?kind=nft");
    assert.equal(mySparkzHref({ kind: "all", sort: "hearth" }), "/my-sparkz?sort=hearth");
    assert.equal(mySparkzHref({ kind: "bounty", sort: "hearth" }), "/my-sparkz?kind=bounty&sort=hearth");
  });
});

describe("counts, filter and sort", () => {
  test("counts every kind before filtering, zero for kinds with no rows", () => {
    assert.deepEqual(countMySparkz(ROWS), { all: 5, bounty: 1, boost: 1, event: 1, token: 1, nft: 0, moment: 1 });
  });

  test("every chip has a count key", () => {
    const c = countMySparkz([]);
    for (const f of MY_SPARKZ_FILTERS) assert.equal(c[f.value], 0, f.value);
  });

  test("a kind chip keeps only that kind", () => {
    const out = filterAndSortMySparkz(ROWS, { kind: "bounty", sort: "newest" });
    assert.deepEqual(out.map((r) => r.key), ["bounty:1"]);
  });

  test("newest sort is by date, newest first", () => {
    const shuffled = [ROWS[3], ROWS[0], ROWS[4], ROWS[2], ROWS[1]];
    const out = filterAndSortMySparkz(shuffled, { kind: "all", sort: "newest" });
    assert.deepEqual(out.map((r) => r.key), ["boost:z", "bounty:1", "spark:e", "spark:m", "token:z"]);
  });

  test("by-Hearth sort is A to Z by Hearth name, newest first inside a Hearth", () => {
    const out = filterAndSortMySparkz(ROWS, { kind: "all", sort: "hearth" });
    assert.deepEqual(out.map((r) => [r.hearth.name, r.key]), [
      ["Alpha", "bounty:1"],
      ["Alpha", "spark:m"],
      ["Beta", "spark:e"],
      ["ZABAL", "token:z"],
      ["Zoostr", "boost:z"],
    ]);
  });

  test("does not change the input array", () => {
    const before = ROWS.map((r) => r.key);
    filterAndSortMySparkz(ROWS, { kind: "all", sort: "hearth" });
    assert.deepEqual(ROWS.map((r) => r.key), before);
  });

  test("a chip with no rows filters to empty, and has its own empty state", () => {
    assert.deepEqual(filterAndSortMySparkz(ROWS, { kind: "nft", sort: "newest" }), []);
    for (const f of MY_SPARKZ_FILTERS) {
      const e = emptyStateFor(f.value);
      assert.ok(e.text.length > 0, f.value);
      assert.ok(e.cta.href.startsWith("/"), f.value);
    }
    assert.notEqual(emptyStateFor("bounty").text, emptyStateFor("all").text);
  });
});

describe("row detail and next action", () => {
  test("bounty: open or closed with claims, and a poidh link", () => {
    assert.equal(rowDetail(ROWS[1]), "Open, 2 claims");
    assert.deepEqual(nextAction(ROWS[1]), { type: "link", label: "See claims", href: "https://poidh.xyz/base/bounty/1028", external: true });
    const closedNone: MySpark = { ...ROWS[1], bounty: { state: "closed", claims: 0, poidhId: "1028", url: "https://poidh.xyz/base/bounty/1028" } };
    assert.equal(rowDetail(closedNone), "Closed, 0 claims");
    assert.equal(nextAction(closedNone).label, "View on poidh");
    // Every claim is read now, so a count past 10 is shown as it is, not as "10+".
    const many: MySpark = { ...ROWS[1], bounty: { state: "open", claims: 62, poidhId: "1028", url: "https://poidh.xyz/base/bounty/1028" } };
    assert.equal(rowDetail(many), "Open, 62 claims");
    const capped: MySpark = { ...ROWS[1], bounty: { state: "open", claims: 500, poidhId: "1028", url: "https://poidh.xyz/base/bounty/1028" } };
    assert.equal(rowDetail(capped), "Open, 500+ claims");
  });

  test("red control: an unread bounty never says open", () => {
    const unread: MySpark = { ...ROWS[1], bounty: { state: "unknown", claims: null, poidhId: "1028", url: "https://poidh.xyz/base/bounty/1028" } };
    assert.equal(rowDetail(unread), "Status not readable right now");
    assert.doesNotMatch(rowDetail(unread), /Open/);
  });

  test("boost: says how many times, and opens the Hearth", () => {
    assert.equal(rowDetail(ROWS[0]), "Boosted once");
    assert.equal(rowDetail({ ...ROWS[0], boosts: 3 }), "Boosted 3 times");
    assert.deepEqual(nextAction(ROWS[0]), { type: "link", label: "View", href: "/c/zoostr", external: false });
  });

  test("a live or planned Spark is shared; an ended one is viewed", () => {
    assert.deepEqual(nextAction(ROWS[2]), { type: "share", label: "Share", path: "/c/beta", text: "Launch night on Beta" });
    assert.equal(rowDetail(ROWS[2]), "Live");
    assert.equal(nextAction(ROWS[3]).label, "View");
    assert.equal(rowDetail(ROWS[3]), "Ended");
  });

  test("dates: short, UTC, empty for missing or bad input", () => {
    assert.equal(formatSparkDate("2026-11-29T23:30:00Z"), "Nov 29, 2026");
    assert.equal(formatSparkDate(""), "");
    assert.equal(formatSparkDate("not a date"), "");
  });

  test("public copy carries no price, betting, raise or investment words", () => {
    const text = [
      ...ROWS.flatMap((r) => [rowDetail(r), nextAction(r).label]),
      ...MY_SPARKZ_FILTERS.map((f) => emptyStateFor(f.value).text),
      ...MY_SPARKZ_FILTERS.map((f) => f.label),
    ].join(" ");
    assert.doesNotMatch(text, /\b(price|bet|betting|odds|raise|invest|investment|profit|returns?)\b/i);
  });
});
