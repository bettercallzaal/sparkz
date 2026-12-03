import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MCP_LIMITS } from "./features.ts";

// The published limits must match originAllowed in src/lib/zao-mcp/server.ts,
// which also accepts localhost and 127.0.0.1 origins.
const server = readFileSync(join(process.cwd(), "src/lib/zao-mcp/server.ts"), "utf8");
const originLine = MCP_LIMITS.find((l) => l.startsWith("Browser calls"));

test("the server still accepts local origins (guards this test's premise)", () => {
  assert.ok(server.includes('h === "localhost" || h === "127.0.0.1"'));
});

test("the limits text names the local-origin exception", () => {
  assert.ok(originLine, "no Browser calls line in MCP_LIMITS");
  assert.match(originLine, /localhost/);
  assert.match(originLine, /127\.0\.0\.1/);
});
