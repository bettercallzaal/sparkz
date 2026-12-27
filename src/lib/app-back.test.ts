import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_TABS } from "./app-tabs";
import { BACK_SLOW_CHECKS, BACK_WAIT_MS, goBackOrHome, showsAppBack } from "./app-back";

// The iPhone app's back arrow (ORD-2570): on every page that is not a tab, hidden on the
// website, and a tap always goes somewhere.

const components = join(process.cwd(), "src", "app", "_components");

test("no arrow on the five tabs", () => {
  assert.equal(APP_TABS.length, 5);
  for (const t of APP_TABS) {
    // Listen's address has a part after the "?", which is what tells it from Explore.
    const url = new URL(t.href, "https://trysparkz.com");
    assert.equal(showsAppBack(url.pathname, url.search), false, t.href);
  }
  assert.equal(showsAppBack("/my-hearths/"), false);
});

test("an arrow on every other page", () => {
  for (const p of ["/c/x", "/explore", "/blog/x", "/blog", "/t/x", "/hearths", "/c/x/settings", "/profile/x", "/my-hearthsx"]) {
    assert.equal(showsAppBack(p), true, p);
  }
  // Plain Explore is not Listen, whatever else is after the "?".
  assert.equal(showsAppBack("/explore", "?music=2"), true);
  assert.equal(showsAppBack("/explore", "?q=x"), true);
});

test("hidden on the website: the arrow is display none unless the app marks the page", () => {
  const src = readFileSync(join(components, "AppBack.tsx"), "utf8");
  assert.match(src, /className="app-only [^"]*\bhidden\b[^"]*"/);
  assert.match(src, /\bh-11 w-11\b/, "44 px, the smallest size a finger can hit");
  assert.match(src, /aria-label="Back"/);
  assert.match(src, /if \(!showsAppBack\(pathname, search\)\) return null;/);
  assert.match(src, /export default function AppBack\(\)/, "not BackButton: that name is Back this song");
  const css = readFileSync(join(components, "..", "shell.css"), "utf8");
  assert.match(css, /html\[data-shell="ios"\] \.app-only \{\s*display: inline-flex;\s*\}/);
  // Red control: no rule shows .app-only without the app's mark on <html>.
  assert.equal(css.match(/\.app-only/g)?.length, 1);
  const header = readFileSync(join(components, "Header.tsx"), "utf8");
  assert.match(header, /<AppBack \/>\s*<Link href="\/"/, "just before the flame");
});

function run(opts: { moves: boolean; canGoBack?: boolean; movesAfter?: number }) {
  let href = "https://trysparkz.com/c/x";
  const calls: string[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  goBackOrHome({
    href: () => href,
    back: () => {
      calls.push("back");
      if (opts.moves) href = "https://trysparkz.com/explore";
    },
    home: () => calls.push("home"),
    canGoBack: opts.canGoBack,
    wait: (fn, ms) => timers.push({ fn, ms }),
  });
  // Run each wait in turn; a wait may start the next one. movesAfter: the page behind
  // is slow, and the address changes only after that many waits.
  for (let i = 0; i < timers.length; i++) {
    if (opts.movesAfter === i + 1) href = "https://trysparkz.com/explore";
    timers[i].fn();
  }
  return { calls, waits: timers.map((t) => t.ms) };
}

test("with a page behind, the arrow goes back one page and stops there", () => {
  assert.deepEqual(run({ moves: true }), { calls: ["back"], waits: [BACK_WAIT_MS] });
  assert.deepEqual(run({ moves: true, canGoBack: true }), { calls: ["back"], waits: [BACK_WAIT_MS] });
});

test("a slow page behind is waited for, not replaced by Home", () => {
  // The browser says a page is behind, and it needs a full load: 2 seconds, then it is there.
  const slow = run({ moves: false, canGoBack: true, movesAfter: 7 });
  assert.deepEqual(slow.calls, ["back"], "no jump Home while the page behind loads");
  assert.equal(slow.waits.length, 7, "it stops looking once the address has changed");
  // Where the browser cannot say, the single short wait stays as it was.
  assert.deepEqual(run({ moves: false, movesAfter: 7 }), { calls: ["back", "home"], waits: [BACK_WAIT_MS] });
});

test("with nothing behind, the arrow goes Home: it never does nothing", () => {
  // Opened from a link or reopened on the saved page: back() changes nothing.
  assert.deepEqual(run({ moves: false }), { calls: ["back", "home"], waits: [BACK_WAIT_MS] });
  // The browser said a page was behind but nothing moved: Home after the longer look.
  const stuck = run({ moves: false, canGoBack: true });
  assert.deepEqual(stuck.calls, ["back", "home"]);
  assert.equal(stuck.waits.length, BACK_SLOW_CHECKS);
  // The browser already says nothing is behind: straight Home, no wait.
  assert.deepEqual(run({ moves: false, canGoBack: false }), { calls: ["home"], waits: [] });
  assert.equal(BACK_WAIT_MS, 300);
});
