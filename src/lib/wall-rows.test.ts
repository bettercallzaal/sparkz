import assert from "node:assert/strict";
import { test } from "node:test";
import { wallRows } from "./wall-rows";

test("every picture is in one full row, whatever the number", () => {
  for (let n = 1; n <= 40; n++) {
    const shapes = Array.from({ length: n }, (_, i) => (i % 3 ? 0.667 : 1));
    const rows = wallRows(shapes, 3.6);
    assert.equal(rows.length, n);
    for (let i = 0; i < n; i += rows[i].count) {
      const row = shapes.slice(i, i + rows[i].count);
      assert.equal(row.length, rows[i].count);
      assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - rows[i].sum) < 1e-9);
    }
  }
});

test("sixteen musicians leave nobody alone on a phone", () => {
  const rows = wallRows([1, 0.667, 0.667, 0.667, 0.667, 1, 1, 0.739, 0.667, 0.667, 1, 1, 1, 1, 1, 1], 1.8);
  assert.ok(rows.every((r) => r.count >= 2 && r.count <= 3));
});

test("an empty wall is empty", () => assert.deepEqual(wallRows([], 2), []));
