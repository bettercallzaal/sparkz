import assert from "node:assert/strict";
import test from "node:test";
import { isMusicOnlyFilterEmpty } from "./explore-empty-state";

test("the empty Listen view is recognized as a music-only filter", () => {
  assert.equal(isMusicOnlyFilterEmpty({ music: true, query: "", types: 0, statuses: 0, otherFlags: 0 }), true);
});

test("other active filters keep the generic empty state", () => {
  assert.equal(isMusicOnlyFilterEmpty({ music: false, query: "", types: 0, statuses: 0, otherFlags: 0 }), false);
  assert.equal(isMusicOnlyFilterEmpty({ music: true, query: "", types: 1, statuses: 0, otherFlags: 0 }), false);
  assert.equal(isMusicOnlyFilterEmpty({ music: true, query: "artist", types: 0, statuses: 0, otherFlags: 0 }), false);
  assert.equal(isMusicOnlyFilterEmpty({ music: true, query: "", types: 0, statuses: 0, otherFlags: 1 }), false);
});
