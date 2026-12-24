import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LAST_PAGE_KEY,
  LAST_PAGE_MAX_AGE_MS,
  forgetLastPage,
  isPlainHome,
  lastPageRecord,
  pageAction,
  readLastPage,
  savablePath,
} from "./last-page";

// The iPhone app reopens the page you were on (ORD-2570). This is the live website the
// released app loads, so a wrong rule here reaches every phone on merge.

const NOW = 1_800_000_000_000;
const MIN = 60 * 1000;
const record = (path: unknown, at: unknown = NOW) => JSON.stringify({ path, at });

test("pages on the allowed list are saved", () => {
  for (const p of ["/c/zoostr", "/c/coc-concertz", "/t/wavewarz", "/explore", "/my-hearths", "/my-sparkz", "/hearths", "/zao", "/blog", "/blog/day-1"]) {
    assert.equal(savablePath(p), p, p);
  }
  assert.equal(savablePath("/c/zoostr/"), "/c/zoostr", "a trailing slash is the same page");
});

test("sign-in, Me, admin, settings and Discord link pages are never saved", () => {
  const refused = [
    "/", "/profile", "/profile/anything", "/admin", "/admin/reports", "/admin-sign-in",
    "/c/x/settings", "/c/x/hat", "/c", "/c/", "/t", "/link/discord", "/auth/google", "/start",
    "/access", "/search", "/api/auth/me", "/exploremore", "/explore/x", "/my-hearths/x",
    "/blog/a/b", "//evil.com", "/c//evil.com", "/c/..", "/c/../profile", "/c/x/../../profile",
    "/c/%2e%2e", "/c/x\\y", "/c/x y", "https://evil.com/c/x", "c/x", "",
  ];
  for (const p of refused) assert.equal(savablePath(p), null, JSON.stringify(p));
});

test("everything after the ? is dropped, except music=1 on Explore", () => {
  assert.equal(savablePath("/c/x", "?code=abc&state=def"), "/c/x");
  assert.equal(savablePath("/c/x", "?next=//evil.com"), "/c/x");
  assert.equal(savablePath("/explore", "?music=1"), "/explore?music=1");
  assert.equal(savablePath("/explore", "?music=1&code=abc"), "/explore?music=1");
  assert.equal(savablePath("/explore", "?music=2"), "/explore");
  assert.equal(savablePath("/explore", "?q=secret"), "/explore");
  assert.equal(savablePath("/my-hearths", "?music=1"), "/my-hearths");
  assert.equal(savablePath("/profile", "?code=abc"), null);
  assert.equal(lastPageRecord("/c/x", "?code=abc", NOW), record("/c/x"));
  assert.ok(!lastPageRecord("/c/x", "?code=abc", NOW)!.includes("abc"), "what came after the ? is not kept");
  assert.equal(lastPageRecord("/profile", "", NOW), null);
});

test("a saved page is good for under 30 minutes: 29 passes, 31 fails", () => {
  assert.equal(LAST_PAGE_MAX_AGE_MS, 30 * MIN);
  assert.equal(readLastPage(record("/c/x", NOW - 29 * MIN), NOW), "/c/x");
  assert.equal(readLastPage(record("/c/x", NOW - 31 * MIN), NOW), null);
  assert.equal(readLastPage(record("/c/x", NOW - 30 * MIN), NOW), null);
  assert.equal(readLastPage(record("/c/x", NOW + MIN), NOW), null, "a time in the future is not trusted");
  assert.equal(readLastPage(record("/explore?music=1"), NOW), "/explore?music=1");
});

test("broken saved text is ignored", () => {
  const broken: unknown[] = [
    null, undefined, 7, "", "not json", "{", "null", "[]", '"/c/x"', "{}",
    JSON.stringify({ path: "/c/x" }),
    JSON.stringify({ at: NOW }),
    record("/c/x", "now"), record("/c/x", null), record(7), record(null), record(["/c/x"]),
    record("/c/" + "x".repeat(700)),
  ];
  for (const raw of broken) assert.equal(readLastPage(raw, NOW), null, String(raw));
});

test("a saved address that was changed by hand is refused: it must pass safeReturnPath and the list", () => {
  const planted = [
    "//evil.com", "https://evil.com", "/\\evil.com", "/.//evil.com", "javascript:alert(1)",
    "/profile", "/admin", "/c/x/settings", "/link/discord", "/",
    "/c/x?code=abc", "/c/x#boost", "/explore?music=1&next=//evil.com", "/c/../profile",
  ];
  for (const p of planted) assert.equal(readLastPage(record(p), NOW), null, p);
  const src = readFileSync(join(process.cwd(), "src", "lib", "last-page.ts"), "utf8");
  assert.match(src, /import \{ safeReturnPath \} from "\.\/return-path"/);
});

test("only plain Home may be replaced, so a tapped link wins", () => {
  assert.ok(isPlainHome("/"));
  assert.ok(isPlainHome("/", "?shell=ios"));
  assert.ok(!isPlainHome("/", "?ref=cast"));
  assert.ok(!isPlainHome("/", "?shell=ios&code=abc"));
  assert.ok(!isPlainHome("/", "", "#intro"));
  assert.ok(!isPlainHome("/c/x"));
  assert.ok(!isPlainHome("/explore"));
});

const ctx = {
  shell: true,
  firstPage: true,
  page: { pathname: "/", search: "", hash: "" },
  saved: record("/c/x", NOW - 5 * MIN) as unknown,
  notFound: false,
  now: NOW,
};

test("a fresh start on Home reopens the saved page", () => {
  assert.deepEqual(pageAction(ctx), { do: "restore", path: "/c/x" });
  assert.deepEqual(pageAction({ ...ctx, page: { pathname: "/", search: "?shell=ios" } }), { do: "restore", path: "/c/x" });
});

test("no reopen: later Home taps, a tapped link, an old page, nothing saved", () => {
  // Tapping the Home tab later in the same launch clears the saved page and stays on Home.
  assert.deepEqual(pageAction({ ...ctx, firstPage: false }), { do: "forget" });
  // A tapped Hearth link starts on that Hearth, and that Hearth becomes the saved page.
  assert.deepEqual(pageAction({ ...ctx, page: { pathname: "/c/y", search: "" } }), { do: "save", record: record("/c/y") });
  assert.deepEqual(pageAction({ ...ctx, page: { pathname: "/profile", search: "" } }), { do: "forget" });
  assert.deepEqual(pageAction({ ...ctx, page: { pathname: "/", search: "?ref=cast" } }), { do: "forget" });
  assert.deepEqual(pageAction({ ...ctx, saved: record("/c/x", NOW - 31 * MIN) }), { do: "forget" });
  assert.deepEqual(pageAction({ ...ctx, saved: null }), { do: "forget" });
  assert.deepEqual(pageAction({ ...ctx, saved: record("//evil.com") }), { do: "forget" });
});

test("the not-found page is not saved, so a deleted Hearth is reopened once at most", () => {
  const onMissing = { ...ctx, firstPage: false, page: { pathname: "/c/gone", search: "" } };
  assert.deepEqual(pageAction({ ...onMissing, notFound: true }), { do: "forget" });
  assert.deepEqual(pageAction(onMissing), { do: "save", record: record("/c/gone") });
  const notFound = readFileSync(join(process.cwd(), "src", "app", "not-found.tsx"), "utf8");
  assert.match(notFound, /<main data-not-found /);
  // The page can load after its address was saved, so it also clears the saved page itself.
  assert.match(notFound, /<ForgetLastPage \/>/);
  const forget = readFileSync(join(process.cwd(), "src", "app", "_components", "ForgetLastPage.tsx"), "utf8");
  assert.match(forget, /useEffect\(\(\) => \{\s*forgetLastPage\(\);\s*\}, \[\]\);/);
});

test("the website without the app never saves and never reopens", () => {
  const pages = ["/", "/c/x", "/explore", "/profile"];
  for (const pathname of pages) {
    for (const firstPage of [true, false]) {
      assert.deepEqual(pageAction({ ...ctx, shell: false, firstPage, page: { pathname, search: "" } }), { do: "nothing" });
    }
  }
  // The hook hands isShell() to pageAction and listens for the background only in the app.
  const hook = readFileSync(join(process.cwd(), "src", "app", "_components", "useLastPage.ts"), "utf8");
  assert.match(hook, /const shell = isShell\(\);\s*const target = track\(shell, shell && firstPageOfLaunch\(\)\);/);
  assert.match(hook, /if \(!isShell\(\)\) return;\s*const save = /);
  assert.equal(hook.match(/localStorage\.setItem/g)?.length, 1, "one place saves");
  assert.match(hook, /if \(action\.do === "save"\) window\.localStorage\.setItem\(LAST_PAGE_KEY, action\.record\)/);
  const shell = readFileSync(join(process.cwd(), "src", "app", "_components", "NativeShell.tsx"), "utf8");
  assert.match(shell, /useLastPage\(isShell\)/);
});

test("signing out clears the saved page", () => {
  const src = readFileSync(join(process.cwd(), "src", "lib", "auth-session-client.ts"), "utf8");
  const signOut = src.slice(src.indexOf("export async function signOut"), src.indexOf("export const BACKED_KEY"));
  assert.match(signOut, /finally \{[\s\S]*forgetLastPage\(\);/, "cleared even when the server cannot be reached");

  const store = new Map<string, string>([[LAST_PAGE_KEY, record("/c/x")], ["other", "kept"]]);
  const g = globalThis as { window?: unknown };
  const before = g.window;
  g.window = { localStorage: { removeItem: (k: string) => store.delete(k) } };
  try {
    forgetLastPage();
  } finally {
    g.window = before;
  }
  assert.deepEqual([...store.keys()], ["other"]);
  // No browser at all: it must not throw.
  assert.doesNotThrow(() => forgetLastPage());
});
