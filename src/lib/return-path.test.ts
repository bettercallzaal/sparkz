import test from "node:test";
import assert from "node:assert/strict";
import { safeReturnPath } from "./return-path";

test("keeps a same-site path, query and hash", () => {
  assert.equal(safeReturnPath("/c/zao-stock#boost"), "/c/zao-stock#boost");
  assert.equal(safeReturnPath("/c/zao-stock?tab=sparks#boost"), "/c/zao-stock?tab=sparks#boost");
  assert.equal(safeReturnPath("/"), "/");
});

test("rejects absolute and external URLs", () => {
  for (const bad of [
    "https://evil.example/c/x",
    "http://evil.example",
    "//evil.example",
    "///evil.example",
    "/" + String.fromCharCode(92) + "evil.example",
    String.fromCharCode(92, 92) + "evil.example",
    "javascript:alert(1)",
    "data:text/html,hi",
    "evil.example/path",
    "c/zao-stock",
    "/\t/evil.example",
    "/\n/evil.example",
    "https:/evil.example",
  ]) {
    assert.equal(safeReturnPath(bad), null, bad);
  }
});

test("rejects missing, non-string and oversized values", () => {
  assert.equal(safeReturnPath(undefined), null);
  assert.equal(safeReturnPath(null), null);
  assert.equal(safeReturnPath(42), null);
  assert.equal(safeReturnPath(""), null);
  assert.equal(safeReturnPath("/" + "a".repeat(400)), null);
});

test("rejects paths whose dot segments collapse into a protocol-relative URL", () => {
  for (const bad of ["/.//evil.com", "/a/..//evil.com", "/%2e//evil.com", "/%2e%2e//evil.com"]) {
    assert.equal(safeReturnPath(bad), null, bad);
  }
  assert.equal(safeReturnPath("/c/sparkz#boost"), "/c/sparkz#boost");
  assert.equal(safeReturnPath("/c/x?x=1"), "/c/x?x=1");
});
