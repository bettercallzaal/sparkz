import assert from "node:assert/strict";
import { test } from "node:test";
import { sparkHeat } from "@/lib/spark-heat";

test("more streams burn hotter, and a quiet song stays calm", () => {
  assert.deepEqual([0, 99, 100, 999, 1000, 1799, 1800, 4241].map(sparkHeat), [0, 0, 1, 1, 2, 2, 3, 3]);
});
