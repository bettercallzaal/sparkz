import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { wallSizes } from "./wall-sizes";
import { smallPicture } from "./small-picture";

const SQUARES = { big: 4, wide: 2, one: 1 };

test("a wall of any length ends in a full row", () => {
  for (let n = 13; n < 80; n++) {
    const sizes = wallSizes(n);
    assert.equal(sizes.length, n);
    assert.equal(sizes.reduce((sum, s) => sum + SQUARES[s], 0) % 4, 0, `${n} Hearths`);
    assert.equal(sizes[0], "big");
  }
});

test("a short list has no big picture", () => {
  assert.ok(wallSizes(5).every((s) => s === "one"));
  assert.deepEqual(wallSizes(0), []);
});

test("a picture without a small copy is shown as it is, and every small copy is in the repo", () => {
  assert.equal(smallPicture("https://example.com/new.png"), "https://example.com/new.png");
  assert.equal(smallPicture(null), null);
  const listed = readFileSync(join(process.cwd(), "src", "lib", "small-picture.ts"), "utf8").match(/\/hearths\/small\/[^"]+/g) ?? [];
  assert.ok(listed.length > 0);
  for (const f of listed) assert.ok(existsSync(join(process.cwd(), "public", f)), f);
});
