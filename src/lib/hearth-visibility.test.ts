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
  assert.equal(canViewHearth({ metadata: { review: "pending" } }, 42, { fid: 7, address: null }, false), false);
  assert.equal(canViewHearth({ metadata: { review: "pending" } }, 42, owner, false), true);
  assert.equal(canViewHearth({ metadata: { review: "pending" } }, 42, null, true), true);
  assert.equal(canViewHearth({ metadata: { review: "approved" } }, 42, null, false), true);
});

test("a pending Hearth owned by a wallet is visible to that wallet's session only", () => {
  const wallet = "0xabcdef0123456789abcdef0123456789abcdef01";
  assert.equal(canViewHearth({ metadata: { review: "pending" } }, null, { fid: null, address: wallet }, false, wallet.toUpperCase().replace("0X", "0x")), true);
  assert.equal(canViewHearth({ metadata: { review: "pending" } }, null, { fid: null, address: "0x1111111111111111111111111111111111111111" }, false, wallet), false);
  assert.equal(canViewHearth({ metadata: { review: "pending" } }, null, { fid: 7, address: null }, false, wallet), false);
});
