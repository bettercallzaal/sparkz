import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryLimitHit, resetMemoryLimits } from "./memory-limit";

test("the limit refuses the call after `limit` hits and lets it through once the window passes", () => {
  resetMemoryLimits();
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(memoryLimitHit("a", 3, 1000, t0 + i), false);
  assert.equal(memoryLimitHit("a", 3, 1000, t0 + 10), true, "fourth call inside the window is refused");
  assert.equal(memoryLimitHit("a", 3, 1000, t0 + 20), true, "a refused call is not counted, so it stays refused");
  assert.equal(memoryLimitHit("b", 3, 1000, t0 + 20), false, "another key has its own window");
  assert.equal(memoryLimitHit("a", 3, 1000, t0 + 1001), false, "the first hit has aged out");
});

test("a flood of new keys does not reset a key that is already at its limit", () => {
  resetMemoryLimits();
  const t0 = 2_000_000;
  for (let i = 0; i < 3; i++) memoryLimitHit("victim", 3, 60_000, t0 + i);
  assert.equal(memoryLimitHit("victim", 3, 60_000, t0 + 5), true, "victim is limited");
  for (let i = 0; i < 10_001; i++) memoryLimitHit(`flood-${i}`, 3, 60_000, t0 + 10);
  assert.equal(memoryLimitHit("victim", 3, 60_000, t0 + 20), true, "victim stays limited after 10,001 other keys");
});

test("a new key is still counted when the map is full of live keys", () => {
  resetMemoryLimits();
  const t0 = 3_000_000;
  for (let i = 0; i < 10_000; i++) memoryLimitHit(`live-${i}`, 30, 600_000, t0);
  for (let i = 0; i < 5; i++) assert.equal(memoryLimitHit("email-code:x", 5, 600_000, t0 + 1 + i), false);
  assert.equal(memoryLimitHit("email-code:x", 5, 600_000, t0 + 10), true, "sixth code to the new address is refused");
});

test("keys with no hit inside the longest window are dropped first", () => {
  resetMemoryLimits();
  const t0 = 4_000_000;
  for (let i = 0; i < 3; i++) memoryLimitHit("old", 3, 60_000, t0 + i);
  for (let i = 0; i < 9_999; i++) memoryLimitHit(`live-${i}`, 30, 600_000, t0 + 700_000);
  for (let i = 0; i < 3; i++) memoryLimitHit("keep", 3, 600_000, t0 + 700_001 + i);
  memoryLimitHit("new", 3, 600_000, t0 + 700_010);
  assert.equal(memoryLimitHit("keep", 3, 600_000, t0 + 700_020), true, "a live key at its limit survives the prune");
});

test("when every key is at its limit, a new key is refused and no limited key is reset", () => {
  resetMemoryLimits();
  const t0 = 5_000_000;
  for (let i = 0; i < 10_000; i++) memoryLimitHit(`full-${i}`, 1, 600_000, t0);
  assert.equal(memoryLimitHit("full-0", 1, 600_000, t0 + 1), true, "first key is limited");
  for (let i = 0; i < 50; i++) assert.equal(memoryLimitHit(`flood-${i}`, 1, 600_000, t0 + 2), true, "new key refused, map full of limited keys");
  assert.equal(memoryLimitHit("full-0", 1, 600_000, t0 + 3), true, "first key still limited after the flood");
  assert.equal(memoryLimitHit("full-9999", 1, 600_000, t0 + 3), true, "last key still limited after the flood");
});
