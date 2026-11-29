import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MY_HEARTHS_QUERY,
  activityByHearth,
  countMyHearths,
  decorateMyHearths,
  emptyStateFor,
  formatActivityDate,
  hearthPill,
  matchesSearch,
  myHearthsHref,
  myHearthsQueryOrDefault,
  parseMyHearthsQuery,
  rolesLine,
  viewMyHearths,
  type MyHearthView,
  type MyHearthsQuery,
} from "./my-hearths-view";
import type { MyHearthRole } from "./my-sparkz";

function row(slug: string, name: string, roles: MyHearthRole[], last_activity: string, description = ""): MyHearthView {
  return {
    slug,
    name,
    type: "oss",
    status: "spark",
    review: null,
    roles,
    last_at: last_activity,
    logo: null,
    description,
    boosts: 0,
    backers: 0,
    last_activity,
    pill: { label: "lit", tone: "lit" },
  };
}

const ROWS: MyHearthView[] = [
  row("alpha", "Alpha", ["owner"], "2026-11-20", "A music Hearth"),
  row("beta", "beta", ["owner", "backer"], "2026-11-25", "Open-source tools"),
  row("gamma", "Gamma", ["backer"], "2026-11-28", "100% community, under_score"),
  row("delta", "Delta", ["team"], "2026-11-10", "Festival crew"),
];

const q = (over: Partial<MyHearthsQuery> = {}): MyHearthsQuery => ({ ...DEFAULT_MY_HEARTHS_QUERY, ...over });

// ---------- query parsing ----------

test("query: defaults are All, Last activity, no search", () => {
  const r = parseMyHearthsQuery({});
  assert.ok(r.success);
  assert.deepEqual(r.data, { role: "all", sort: "activity", q: "" });
});

test("query: search is trimmed and capped at 80 characters", () => {
  const r = parseMyHearthsQuery({ q: "  music  " });
  assert.ok(r.success);
  assert.equal(r.data.q, "music");
  assert.equal(parseMyHearthsQuery({ q: "x".repeat(80) }).success, true);
  assert.equal(parseMyHearthsQuery({ q: "x".repeat(81) }).success, false);
});

test("red control: an unknown role or sort fails the parse; the page falls back to defaults", () => {
  assert.equal(parseMyHearthsQuery({ role: "whale" }).success, false);
  assert.equal(parseMyHearthsQuery({ sort: "price" }).success, false);
  assert.deepEqual(myHearthsQueryOrDefault({ role: "whale", q: "kept?" }), DEFAULT_MY_HEARTHS_QUERY);
  // A repeated param reads its first value.
  assert.equal(myHearthsQueryOrDefault({ role: ["team", "owner"] }).role, "team");
});

test("href: defaults stay out of the URL, the rest is encoded", () => {
  assert.equal(myHearthsHref(q()), "/my-hearths");
  assert.equal(myHearthsHref(q({ role: "backer", sort: "name", q: "a&b" })), "/my-hearths?role=backer&sort=name&q=a%26b");
});

// ---------- counts ----------

test("counts: each role counted once per Hearth, All is every row", () => {
  assert.deepEqual(countMyHearths(ROWS), { all: 4, owner: 2, backer: 2, team: 1 });
  assert.deepEqual(countMyHearths([]), { all: 0, owner: 0, backer: 0, team: 0 });
});

test("view: counts follow the search, the role chip does not change them", () => {
  const { matched, shown } = viewMyHearths(ROWS, q({ role: "owner", q: "o" }));
  // "o" is in beta's and gamma's descriptions only.
  assert.deepEqual(matched.map((r) => r.slug).sort(), ["beta", "gamma"]);
  assert.deepEqual(countMyHearths(matched), { all: 2, owner: 1, backer: 2, team: 0 });
  assert.deepEqual(shown.map((r) => r.slug), ["beta"]);
});

// ---------- role filter ----------

test("role filter: each chip keeps only rows with that role", () => {
  const slugs = (role: MyHearthsQuery["role"]) => viewMyHearths(ROWS, q({ role })).shown.map((r) => r.slug);
  assert.deepEqual(slugs("all"), ["gamma", "beta", "alpha", "delta"]);
  assert.deepEqual(slugs("owner"), ["beta", "alpha"]);
  assert.deepEqual(slugs("backer"), ["gamma", "beta"]);
  assert.deepEqual(slugs("team"), ["delta"]);
});

// ---------- search ----------

test("search: case-insensitive on name and description", () => {
  assert.equal(matchesSearch(ROWS[0], "ALPHA"), true);
  assert.equal(matchesSearch(ROWS[0], "music"), true);
  assert.equal(matchesSearch(ROWS[0], "festival"), false);
  assert.equal(matchesSearch(ROWS[0], "   "), true, "an empty search matches everything");
});

test("search escaping: %, _, * and regex characters match themselves, never as wildcards", () => {
  const gamma = ROWS[2];
  assert.equal(matchesSearch(gamma, "100%"), true);
  assert.equal(matchesSearch(gamma, "under_score"), true);
  // Red controls: as SQL LIKE or regex these would match every row.
  for (const r of ROWS.filter((x) => x.slug !== "gamma")) {
    assert.equal(matchesSearch(r, "%"), false, `% is not a wildcard (${r.slug})`);
    assert.equal(matchesSearch(r, "_"), false, `_ is not a wildcard (${r.slug})`);
  }
  for (const r of ROWS) {
    assert.equal(matchesSearch(r, ".*"), false);
    assert.equal(matchesSearch(r, "*"), false);
    assert.equal(matchesSearch(r, "\\"), false);
  }
});

// ---------- sort ----------

test("sort: last activity newest first, then name A to Z ignoring case", () => {
  assert.deepEqual(viewMyHearths(ROWS, q()).shown.map((r) => r.slug), ["gamma", "beta", "alpha", "delta"]);
  assert.deepEqual(viewMyHearths(ROWS, q({ sort: "name" })).shown.map((r) => r.slug), ["alpha", "beta", "delta", "gamma"]);
});

test("sort: the input array is not reordered", () => {
  const before = ROWS.map((r) => r.slug);
  viewMyHearths(ROWS, q({ sort: "name" }));
  assert.deepEqual(ROWS.map((r) => r.slug), before);
});

// ---------- pill ----------

test("pill: pending review wins, then lit, tokenized, and anything else passes through", () => {
  assert.deepEqual(hearthPill({ status: "spark", review: "pending" }), { label: "pending", tone: "pending" });
  assert.deepEqual(hearthPill({ status: "tokenized", review: "pending" }), { label: "pending", tone: "pending" });
  assert.deepEqual(hearthPill({ status: "spark", review: null }), { label: "lit", tone: "lit" });
  assert.deepEqual(hearthPill({ status: "spark", review: "approved" }), { label: "lit", tone: "lit" });
  assert.deepEqual(hearthPill({ status: "tokenized", review: null }), { label: "tokenized", tone: "tokenized" });
  assert.deepEqual(hearthPill({ status: "dormant", review: null }), { label: "dormant", tone: "other" });
});

// ---------- counts per Hearth and decoration ----------

test("activity: boosts, distinct backers and newest backing per Hearth from one list", () => {
  const a = activityByHearth([
    { hearth_id: "h1", backer_id: "fid:1", kind: "boost", created_at: "2026-11-01" },
    { hearth_id: "h1", backer_id: "fid:1", kind: "boost", created_at: "2026-11-05" },
    { hearth_id: "h1", backer_id: "fid:2", kind: "backing", created_at: "2026-11-03" },
    { hearth_id: "h2", backer_id: "fid:3", kind: "collect", created_at: "2026-11-02" },
  ]);
  assert.deepEqual(a.get("h1"), { boosts: 2, backers: 2, last_at: "2026-11-05" });
  assert.deepEqual(a.get("h2"), { boosts: 0, backers: 1, last_at: "2026-11-02" });
  assert.equal(a.get("h3"), undefined);
});

test("decorate: description, logo, counts and last activity; a Hearth with no backings shows zero", () => {
  const assembled = [
    { slug: "one", name: "One", type: "oss", status: "spark", review: null, roles: ["owner" as const], last_at: "2026-11-01" },
    { slug: "two", name: "Two", type: "oss", status: "tokenized", review: "pending", roles: ["backer" as const], last_at: "2026-11-04" },
  ];
  const hearths = [
    { id: "h1", slug: "one", name: "One", type: "oss", status: "spark", bio: "  Line one\n line two ", metadata: { image: "https://x.test/a.png" }, created_at: "2026-10-01" },
    { id: "h2", slug: "two", name: "Two", type: "oss", status: "tokenized", bio: null, metadata: { image: "javascript:alert(1)" }, created_at: "2026-10-02" },
  ];
  const out = decorateMyHearths(assembled, hearths, activityByHearth([
    { hearth_id: "h1", backer_id: "fid:9", kind: "boost", created_at: "2026-11-20" },
  ]));
  assert.equal(out[0].description, "Line one line two");
  assert.equal(out[0].logo, "https://x.test/a.png");
  assert.deepEqual([out[0].boosts, out[0].backers, out[0].last_activity], [1, 1, "2026-11-20"]);
  assert.equal(out[1].description, "");
  assert.equal(out[1].logo, null, "an unsafe logo is ignored");
  assert.deepEqual([out[1].boosts, out[1].backers, out[1].last_activity], [0, 0, "2026-11-04"]);
  assert.deepEqual(out[1].pill, { label: "pending", tone: "pending" });
});

// ---------- empty states and labels ----------

test("empty states: one per chip, and a search that found nothing offers to clear it", () => {
  const texts = (["all", "owner", "backer", "team"] as const).map((role) => emptyStateFor(q({ role })).text);
  assert.equal(new Set(texts).size, 4, "each chip has its own empty text");
  assert.equal(emptyStateFor(q()).cta.href, "/explore");
  assert.equal(emptyStateFor(q({ role: "owner" })).cta.href, "/start");
  const s = emptyStateFor(q({ role: "team", q: "zzz" }));
  assert.match(s.text, /zzz/);
  assert.deepEqual(s.cta, { label: "Clear search", href: "/my-hearths?role=team" });
});

test("empty-state and label copy has no betting, price, raise or investment words", () => {
  const all = [
    ...(["all", "owner", "backer", "team"] as const).flatMap((role) => {
      const e = emptyStateFor(q({ role }));
      return [e.text, e.cta.label];
    }),
    rolesLine(["owner", "backer", "team"]),
  ].join(" ");
  assert.doesNotMatch(all, /\b(bet|betting|price|raise|invest|investment|profit|returns?)\b/i);
});

test("roles line and dates", () => {
  assert.equal(rolesLine(["owner", "backer"]), "Yours, you back it");
  assert.equal(rolesLine(["team"]), "On the team");
  assert.equal(rolesLine([]), "");
  assert.equal(formatActivityDate("2026-11-29T23:30:00Z"), "Nov 29, 2026");
  assert.equal(formatActivityDate(""), "");
  assert.equal(formatActivityDate("not a date"), "");
});
