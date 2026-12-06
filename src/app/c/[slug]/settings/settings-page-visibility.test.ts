import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canViewHearth } from "@/lib/hearth-visibility";

const PAGE = join(process.cwd(), "src", "app", "c", "[slug]", "settings", "page.tsx");
const src = readFileSync(PAGE, "utf8");

test("anonymous request for a hidden Hearth settings page gets a 404 before owner_wallet reaches the response", () => {
  const anonymous = null;
  const hiddenMetadata = { review: "pending" };
  const ownerWallet = "0xabcdef0123456789abcdef0123456789abcdef01";
  const canView = canViewHearth(hiddenMetadata, 42, anonymous, false, ownerWallet);
  assert.equal(canView, false, "anonymous viewers cannot see a pending Hearth");
  const response = canView
    ? { status: 200, payload: { owner_wallet: ownerWallet } }
    : { status: 404, payload: null };
  assert.deepEqual(response, { status: 404, payload: null }, "the hidden Hearth returns no payload");

  const gate = src.indexOf("if (!canViewHearth(");
  const render = src.indexOf("return (", src.indexOf("export default async function HearthSettingsPage"));
  assert.notEqual(gate, -1, "settings page checks whether the current viewer may see the Hearth");
  assert.ok(render > gate, "denied requests stop before the page response is rendered");
  assert.match(src.slice(gate, render), /notFound\(\)/, "denied requests use Next.js 404 handling");
  assert.match(src.slice(0, gate), /readSessionClaims\(.*SESSION_COOKIE/, "the gate uses the verified server session cookie");

  const ownerGate = src.indexOf("{canManage ? (", render);
  const ownerGateElse = src.indexOf(") : (", ownerGate);
  assert.ok(ownerGate > render && ownerGateElse > ownerGate, "owner-only client content is conditionally rendered on the server");
  for (const match of src.matchAll(/ownerWallet=\{data\.owner_wallet/g)) {
    assert.ok(match.index! > ownerGate && match.index! < ownerGateElse, "owner wallet props reach client forms only for the owner or an admin");
  }
});
