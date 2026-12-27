import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_TABS, LISTEN_HREF, isListen, onTabPage, tabFor, type AppTab } from "./app-tabs";
import { readLastPage, savablePath, trackPage, LAST_PAGE_KEY } from "./last-page";
import { showsAppBack } from "./app-back";

// The iPhone app's bottom bar: Home, Listen, My Hearths, My Sparkz, Me. My Hearths and
// My Sparkz are Zaal's from 25 Nov 2026; Listen is the fifth tab he picked on 24 Dec 2026
// (ORD-2570), and it is the page the site already has at /explore?music=1. Plain Explore
// is reached from Home, not a tab. This is the live web app the released iOS app loads,
// so a wrong list ships to every phone on merge.

function checkBar(tabs: readonly Pick<AppTab, "title" | "href">[]): void {
  assert.deepEqual(
    tabs.map((t) => t.title),
    ["Home", "Listen", "My Hearths", "My Sparkz", "Me"],
  );
  // Listen lives on Explore's path, so the check is on the whole address: the only tab
  // that may start with /explore is Listen's own.
  assert.ok(!tabs.some((t) => t.href.startsWith("/explore") && t.href !== LISTEN_HREF), "Explore is not a tab");
  assert.ok(tabs.length <= 5, "an iPhone tab bar shows five at most");
}

test("the bar is Home, Listen, My Hearths, My Sparkz, Me, with no Explore tab", () => {
  checkBar(APP_TABS);
  assert.deepEqual(
    APP_TABS.map((t) => t.href),
    ["/", "/explore?music=1", "/my-hearths", "/my-sparkz", "/profile"],
  );
  assert.equal(new Set(APP_TABS.map((t) => t.id)).size, 5, "no id twice");
});

test("red control: the four-tab bar without Listen fails the check", () => {
  const four = [
    { title: "Home", href: "/" },
    { title: "My Hearths", href: "/my-hearths" },
    { title: "My Sparkz", href: "/my-sparkz" },
    { title: "Me", href: "/profile" },
  ];
  assert.throws(() => checkBar(four));
});

test("red control: Listen in place of My Sparkz fails the check", () => {
  const swapped = [
    { title: "Home", href: "/" },
    { title: "Listen", href: LISTEN_HREF },
    { title: "My Hearths", href: "/my-hearths" },
    { title: "Me", href: "/profile" },
  ];
  assert.throws(() => checkBar(swapped));
});

test("red control: the old two-tab bar (Home, Me) fails the check", () => {
  const old = [
    { title: "Home", href: "/" },
    { title: "Me", href: "/profile" },
  ];
  assert.throws(() => checkBar(old));
});

test("red control: a bar with Explore as a tab fails the check", () => {
  const withExplore = [
    { title: "Home", href: "/" },
    { title: "Listen", href: "/explore" },
    { title: "My Hearths", href: "/my-hearths" },
    { title: "My Sparkz", href: "/my-sparkz" },
    { title: "Me", href: "/profile" },
  ];
  assert.throws(() => checkBar(withExplore));
});

test("Listen is lit only on /explore?music=1; plain Explore stays under Home", () => {
  assert.equal(tabFor("/explore", "?music=1").id, "listen");
  assert.equal(tabFor("/explore", "music=1").id, "listen", "with or without the ?");
  assert.equal(tabFor("/explore/", "?music=1").id, "listen");
  assert.equal(tabFor("/explore", "?music=1&shell=ios").id, "listen");
  // Red controls: each of these is Explore on the page (explore/page.tsx), so Home is lit.
  assert.equal(tabFor("/explore").id, "home");
  assert.equal(tabFor("/explore", "").id, "home");
  assert.equal(tabFor("/explore", "?music=2").id, "home");
  assert.equal(tabFor("/explore", "?music=1&music=1").id, "home");
  assert.equal(tabFor("/explore", "?q=music%3D1").id, "home");
  // music=1 lights nothing on any other page.
  assert.equal(tabFor("/", "?music=1").id, "home");
  assert.equal(tabFor("/c/zoostr", "?music=1").id, "home");
  assert.equal(tabFor("/my-hearths", "?music=1").id, "hearths");
  assert.equal(tabFor("/explore/x", "?music=1").id, "home");
  assert.equal(isListen("/explore", "?music=1"), true);
  assert.equal(isListen("/exploremore", "?music=1"), false);
});

test("the Listen tab opens the page the site already has, and reads music the same way", () => {
  const url = new URL(LISTEN_HREF, "https://trysparkz.com");
  assert.equal(url.pathname, "/explore");
  assert.equal(tabFor(url.pathname, url.search).id, "listen", "its own address lights it");
  const dir = join(process.cwd(), "src", "app", "explore");
  const page = readFileSync(join(dir, "page.tsx"), "utf8");
  assert.match(page, /\.music === "1"/, "the page shows songs for music=1");
  assert.match(page, /<ListenClient /, "with the player the site already has");
  // No new page was made for the tab.
  assert.ok(!readdirSync(join(process.cwd(), "src", "app")).includes("listen"), "no /listen page");
  // The header's Listen link, shown on wide screens, goes to the same address.
  const header = readFileSync(join(process.cwd(), "src", "app", "_components", "Header.tsx"), "utf8");
  assert.ok(header.includes(`href="${LISTEN_HREF}"`));
});

test("a tab's own page: the back arrow hides on Listen and stays on plain Explore", () => {
  for (const t of APP_TABS) {
    const url = new URL(t.href, "https://trysparkz.com");
    assert.equal(onTabPage(url.pathname, url.search), true, t.href);
    assert.equal(showsAppBack(url.pathname, url.search), false, t.href);
  }
  assert.equal(onTabPage("/explore"), false);
  assert.equal(showsAppBack("/explore"), true);
  assert.equal(showsAppBack("/explore", "?music=2"), true);
  assert.equal(showsAppBack("/c/zoostr", "?music=1"), true);
  // A page under a tab is not the tab's own page.
  assert.equal(onTabPage("/my-sparkz/anything"), false);
});

test("the saved last page still works with Listen: saved, reopened, and lit", () => {
  const url = new URL(LISTEN_HREF, "https://trysparkz.com");
  assert.equal(savablePath(url.pathname, url.search), LISTEN_HREF);
  const mem = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };
  const local = mem();
  const now = 1_800_000_000_000;
  const env = (page: { pathname: string; search?: string }, session: ReturnType<typeof mem>, at: number) => ({
    shell: true,
    page,
    local: () => local,
    session: () => session,
    notFound: false,
    loading: false,
    now: at,
  });
  // On Listen, then the app goes to the background.
  const first = mem();
  assert.equal(trackPage(env({ pathname: "/explore", search: "?music=1" }, first, now)), null);
  trackPage(env({ pathname: "/explore", search: "?music=1" }, first, now), true);
  assert.equal(readLastPage(local.getItem(LAST_PAGE_KEY), now), LISTEN_HREF);
  // A fresh start on Home ten minutes later reopens Listen, and Listen is the lit tab.
  const reopened = trackPage(env({ pathname: "/" }, mem(), now + 10 * 60 * 1000));
  assert.equal(reopened, LISTEN_HREF);
  const back = new URL(reopened ?? "/", "https://trysparkz.com");
  assert.equal(tabFor(back.pathname, back.search).id, "listen");
});

test("each route selects the right tab; Explore and Hearth pages stay under Home", () => {
  assert.equal(tabFor("/").id, "home");
  assert.equal(tabFor("/explore").id, "home");
  assert.equal(tabFor("/c/zoostr").id, "home");
  assert.equal(tabFor("/my-hearths").id, "hearths");
  assert.equal(tabFor("/my-sparkz").id, "sparkz");
  assert.equal(tabFor("/my-sparkz/anything").id, "sparkz");
  assert.equal(tabFor("/profile").id, "me");
  // Red control: a route that only shares a prefix is not the tab.
  assert.equal(tabFor("/my-hearthsx").id, "home");
});

test("five tabs fit the narrowest iPhone: equal widths, a finger-sized target, one-line labels", () => {
  const src = readFileSync(join(process.cwd(), "src", "app", "_components", "TabBar.tsx"), "utf8");
  // 320 px over five tabs is 64 px each, as long as no tab can grow past its share.
  assert.match(src, /<li key=\{t\.id\} className="min-w-0 flex-1">/);
  assert.ok(320 / APP_TABS.length >= 44, "each tab is at least 44 px wide at 320");
  assert.match(src, /\bmin-h-12\b/, "48 px tall");
  assert.match(src, /text-\[11px\]/, "labels are not shrunk to fit");
  assert.match(src, /whitespace-nowrap/);
  // Short labels: the longest is My Hearths.
  assert.ok(Math.max(...APP_TABS.map((t) => t.title.length)) <= 10);
  // The current tab is marked for a screen reader and for the eye.
  assert.match(src, /aria-current=\{active \? "page" : undefined\}/);
  assert.match(src, /active \? "border-accent text-foreground" : "border-transparent text-muted"/);
  // The 2 px line comes out of the top padding, so the bar stays under the 3.5rem the
  // player and the page leave for it. Red control: py-1.5 with the line is 2 px too tall.
  assert.match(src, /\bborder-t-2 pb-1\.5 pt-1\b/);
  assert.doesNotMatch(src, /border-t-2 py-1\.5/);
  const css = readFileSync(join(process.cwd(), "src", "app", "shell.css"), "utf8");
  assert.match(css, /\.listen-player \{\s*bottom: calc\(3\.5rem \+ env\(safe-area-inset-bottom\)\);/);
  // Every tab has a picture.
  for (const t of APP_TABS) assert.match(src, new RegExp(`\\n  ${t.id}: \\(`), `${t.id} icon`);
});

test("both bars read the part after the ?, inside Suspense", () => {
  for (const file of ["NativeChrome.tsx", "TabBar.tsx", "AppBack.tsx"]) {
    const src = readFileSync(join(process.cwd(), "src", "app", "_components", file), "utf8");
    assert.match(src, /useSearchParams\(\)\.toString\(\)/, `${file} reads it`);
    // Without Suspense a page built ahead of time fails the site build.
    assert.match(src, /<Suspense fallback=/, `${file} wraps it`);
  }
  const chrome = readFileSync(join(process.cwd(), "src", "app", "_components", "NativeChrome.tsx"), "utf8");
  assert.match(chrome, /selectedId: tabFor\(pathname, search\)\.id/);
  assert.match(chrome, /\}, \[pathname, search\]\);/, "the lit tab follows Explore to Listen and back");
  // Tapping Listen while on Explore must go to Listen, not scroll up: same path, other page.
  assert.match(chrome, /if \(onTabPage\(p, q\) && tabFor\(p, q\)\.id === t\.id\) \{/);
  assert.doesNotMatch(chrome, /pathRef\.current === t\.href/);
});

test("the native bar and the HTML fallback both draw the shared list", () => {
  for (const file of ["NativeChrome.tsx", "TabBar.tsx"]) {
    const src = readFileSync(join(process.cwd(), "src", "app", "_components", file), "utf8");
    assert.match(src, /from "@\/lib\/app-tabs"/, `${file} imports the shared list`);
    assert.doesNotMatch(src, /href: "\/profile"/, `${file} has no tab list of its own`);
  }
});

test("both new tabs have a page with a signed-out sign-in prompt", () => {
  // A tab's page may read the URL filter on the server and hand the list to a client
  // component in the same folder, which then holds the signed-out branch.
  for (const dir of ["my-hearths", "my-sparkz"]) {
    const folder = join(process.cwd(), "src", "app", dir);
    const files = readdirSync(folder).filter((f) => f.endsWith(".tsx"));
    assert.ok(files.includes("page.tsx"), `${dir} has a page`);
    const handled = files.some((f) =>
      /state\.kind === "signed-out" && <SignInPrompt/.test(readFileSync(join(folder, f), "utf8")),
    );
    assert.ok(handled, `${dir} handles signed out`);
  }
  const prompt = readFileSync(join(process.cwd(), "src", "app", "_components", "MeList.tsx"), "utf8");
  assert.match(prompt, /href="\/profile"/, "the prompt links to sign-in");
  assert.match(prompt, /href="\/explore"/, "the prompt keeps a way to browse, no dead end");
});
