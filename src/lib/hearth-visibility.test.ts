import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

type Visibility = typeof import("@/lib/hearth-visibility");
// A separate implementation can be substituted for a red control:
// HEARTH_VISIBILITY_AGAINST=/path/to/implementation.mjs node --test this-file.test.ts
const against = process.env.HEARTH_VISIBILITY_AGAINST;
const { canViewHearth } = against
  ? (await import(pathToFileURL(resolve(against)).href) as Visibility)
  : await import("@/lib/hearth-visibility");

test("pending Hearth is hidden from a stranger, visible to its owner and an admin; approved stays public", () => {
  const owner = { fid: 42, address: null };
  assert.equal(canViewHearth({ review: "pending" }, 42, { fid: 7, address: null }, false), false);
  assert.equal(canViewHearth({ review: "pending" }, 42, owner, false), true);
  assert.equal(canViewHearth({ review: "pending" }, 42, null, true), true);
  assert.equal(canViewHearth({ review: "approved" }, 42, null, false), true);
});
