import { test } from "node:test";
import assert from "node:assert/strict";
import { onPlayCounted, playCounted, shownPlays } from "./heard-plays";

test("a counted play shows at once, and only on that song", () => {
  assert.equal(shownPlays("a", 3), 3);
  playCounted("a", 3);
  assert.equal(shownPlays("a", 3), 4);
  assert.equal(shownPlays("b", 3), 3);
  assert.equal(shownPlays(undefined, 3), 3);
});

test("the play is not shown twice once the feed catches up", () => {
  playCounted("c", 3);
  assert.equal(shownPlays("c", 4), 4);
  assert.equal(shownPlays("c", 9), 9);
});

test("a second counted play adds one more, from the old or the fresh number", () => {
  playCounted("d", 3);
  playCounted("d", 3);
  assert.equal(shownPlays("d", 3), 5);
  playCounted("d", 20);
  assert.equal(shownPlays("d", 3), 21);
});

test("listeners hear each counted play until they leave", () => {
  let heard = 0;
  const leave = onPlayCounted(() => heard++);
  playCounted("e", 1);
  leave();
  playCounted("e", 1);
  assert.equal(heard, 1);
});
