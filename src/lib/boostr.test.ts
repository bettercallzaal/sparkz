import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOSTR_HEARTHS, parseBoostrStats, RESPECT_LEADERBOARD_HEARTH_SLUG } from "./boostr";

const body = {
  success: true,
  stats: {
    totalCastsLiked: 383,
    activeContributorsCount: 76,
    allTimeContributorsCount: 94,
    totalLikesGenerated: 22554,
    zabalUsers: [
      { fid: 1, username: "big", followers_count: 90000, pfp_url: "https://x/a.png", zabalLikesCount: 2, zabalEnabled: true },
      { fid: 2, username: "regular", followers_count: 40, pfp_url: null, zabalLikesCount: 50, zabalEnabled: true },
      { fid: 3, username: "idle", followers_count: 10, pfp_url: null, zabalLikesCount: 0, zabalEnabled: false },
    ],
  },
};

test("the crew is ranked by likes given, not followers, and idle members are left out", () => {
  const s = parseBoostrStats(body);
  assert.ok(s);
  assert.deepEqual(s.crew.map((c) => c.username), ["regular", "big"]);
  assert.equal(s.totalLikesGenerated, 22554);
  assert.equal(s.activeContributors, 76);
});

test("the Respect leaderboard Hearth is explicitly included in Boostr", () => {
  assert.equal(RESPECT_LEADERBOARD_HEARTH_SLUG, "zao-fractal");
  assert.equal(BOOSTR_HEARTHS.has(RESPECT_LEADERBOARD_HEARTH_SLUG), true);
});

test("all active crew members are available to the view-all list", () => {
  const many = { ...body, stats: { ...body.stats, zabalUsers: Array.from({ length: 11 }, (_, i) => ({
    fid: i + 1, username: `member${i}`, pfp_url: null, zabalLikesCount: 20 - i,
  })) } };
  assert.equal(parseBoostrStats(many)?.crew.length, 11);
});

test("one bad row (a null username) is skipped; the totals and the other rows still show", () => {
  const withBadRow = {
    ...body,
    stats: {
      ...body.stats,
      zabalUsers: [
        ...body.stats.zabalUsers,
        { fid: 9, username: null, followers_count: null, pfp_url: null, zabalLikesCount: 16, zabalEnabled: false },
      ],
    },
  };
  const s = parseBoostrStats(withBadRow);
  assert.ok(s);
  assert.equal(s.totalLikesGenerated, 22554);
  assert.deepEqual(s.crew.map((c) => c.username), ["regular", "big"]);
});

test("an unexpected body is null, so the page hides numbers instead of showing 0", () => {
  assert.equal(parseBoostrStats(null), null);
  assert.equal(parseBoostrStats({ success: false }), null);
  assert.equal(parseBoostrStats({ stats: { totalCastsLiked: "many" } }), null);
  // A valid stats body with success false, or with no success flag, is not shown.
  assert.equal(parseBoostrStats({ ...body, success: false }), null);
  const { success: _drop, ...noFlag } = body;
  void _drop;
  assert.equal(parseBoostrStats(noFlag), null);
});
