import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const page = read("./page.tsx");
const screen = read("./ProfileScreen.tsx");
const tabs = read("../_components/SettingsTabs.tsx");

test("Me arrives knowing who is signed in: the session is read on the server, with the alpha list applied", () => {
  assert.doesNotMatch(page, /"use client"/);
  assert.match(page, /readSessionClaims\(/);
  assert.match(page, /isAlphaAllowed\(claims\) \? claims : null/);
  assert.match(screen, /useState<number \| null>\(first\.fid\)/);
  assert.match(screen, /useState<string \| null>\(first\.address\)/);
  assert.match(screen, /useState<string \| null>\(first\.accountId\)/);
});

test("Me does not wait on the browser asking the server who is signed in", () => {
  assert.doesNotMatch(screen, /currentFid\(|currentAccountId\(/);
});

test("the settings tabs are real links, so a tap before the page is ready still opens its tab", () => {
  assert.match(tabs, /<a\s+key=\{p\.id\}\s+href=\{`#tab-\$\{p\.id\}`\}\s+role="tab"/);
});
