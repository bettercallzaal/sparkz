import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd(), "src", "app", "_components");

test("signed-out Sign in stays off the phone header so Try Sparkz is the one action", () => {
  const src = readFileSync(join(root, "HeaderAuth.tsx"), "utf8");
  assert.match(src, /className="hidden min-h-11 items-center px-2 text-sm text-muted hover:text-foreground active:text-foreground sm:inline-flex sm:min-h-0 sm:px-0"/);
  assert.match(src, />\s*Sign in\s*</);
});

test("mobile nav says Sign in, and Account once any session exists", () => {
  const src = readFileSync(join(root, "MobileNav.tsx"), "utf8");
  assert.doesNotMatch(src, /Sign in with Farcaster/);
  assert.match(src, /label: "Sign in"/);
  assert.match(src, /hasSession \? "Account" : l\.label/);
  assert.match(src, /useViewer/);
});
