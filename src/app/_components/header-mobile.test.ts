import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd(), "src", "app", "_components");

test("signed-out Sign in stays off the phone header so Try Sparkz is the one action", () => {
  const src = readFileSync(join(root, "HeaderAuth.tsx"), "utf8");
  assert.match(src, /app-sign-in hidden min-h-11 items-center px-2 text-sm text-muted hover:text-foreground active:text-foreground sm:inline-flex sm:min-h-0 sm:px-0`/);
  assert.match(src, />\s*Sign in\s*</);
});

test("the iPhone app, which has no phone menu, still shows the header Sign in", () => {
  const css = readFileSync(join(root, "..", "shell.css"), "utf8");
  assert.match(css, /html\[data-shell="ios"\] \.app-sign-in \{\s*display: inline-flex;\s*\}/);
});

test("mobile nav says Sign in, and Account once any session exists", () => {
  const src = readFileSync(join(root, "MobileNav.tsx"), "utf8");
  assert.doesNotMatch(src, /Sign in with Farcaster/);
  assert.match(src, /isAuthenticated \|\| hasSession \? "Account" : "Sign in"/);
  assert.match(src, /useViewer/);
});
