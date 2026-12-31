import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { bufferedTo, RECONNECTS, shouldReconnect, timeToLoadNext } from "./song-ahead";

test("the next song loads once this one is all here, or half heard", () => {
  assert.equal(timeToLoadNext(10, 200, 200), true);
  assert.equal(timeToLoadNext(10, 200, 60), false);
  assert.equal(timeToLoadNext(100, 200, 110), true);
});

test("nothing loads ahead before a song is really playing", () => {
  assert.equal(timeToLoadNext(1, 200, 200), false);
  assert.equal(timeToLoadNext(10, 0, 0), false);
  assert.equal(timeToLoadNext(10, Number.NaN, 0), false);
});

test("a stuck song gets a new connection, a slow one that still brings data does not", () => {
  assert.equal(shouldReconnect(11_000, 11_000, 0), true);
  assert.equal(shouldReconnect(11_000, 2_000, 0), false);
  assert.equal(shouldReconnect(4_000, 11_000, 0), false);
  assert.equal(shouldReconnect(11_000, 11_000, RECONNECTS), false);
});

test("bufferedTo reads the part around the current time", () => {
  const b = { length: 2, start: (i: number) => [0, 100][i], end: (i: number) => [30, 160][i] };
  assert.equal(bufferedTo(b, 10), 30);
  assert.equal(bufferedTo(b, 120), 160);
  assert.equal(bufferedTo(b, 60), 0);
});

test("the player loads ahead what the queue will really pick", () => {
  const queue = readFileSync(new URL("../app/_components/usePlayQueue.ts", import.meta.url), "utf8");
  assert.equal(queue.match(/\(\) => roll\.current/g)?.length, 2);
  assert.match(queue, /roll\.current = Math\.random\(\);/);
});
