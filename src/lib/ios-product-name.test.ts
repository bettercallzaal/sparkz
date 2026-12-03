import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// ORD-1269: the iOS build's product name is "Sparkz", not "Sparkz App".
const pbxproj = readFileSync(
  join(process.cwd(), "ios/App/App.xcodeproj/project.pbxproj"),
  "utf8",
);

test("the pbxproj sets a product name in at least one build configuration", () => {
  assert.ok(/PRODUCT_NAME = /.test(pbxproj), "no PRODUCT_NAME found, wrong file?");
});

test("no build configuration names the product Sparkz App", () => {
  assert.equal(pbxproj.includes('PRODUCT_NAME = "Sparkz App";'), false);
});

test("every PRODUCT_NAME in the pbxproj is Sparkz", () => {
  const names = [...pbxproj.matchAll(/PRODUCT_NAME = ([^;]+);/g)].map((m) => m[1]);
  assert.ok(names.length >= 2, `expected Debug and Release, found ${names.length}`);
  for (const name of names) assert.equal(name, "Sparkz");
});

test("the built product reference matches the product name", () => {
  assert.ok(pbxproj.includes('path = Sparkz.app;'), "product reference is not Sparkz.app");
  assert.equal(pbxproj.includes("Sparkz App.app"), false, "a reference to Sparkz App.app remains");
});
