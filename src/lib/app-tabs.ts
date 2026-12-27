// The iPhone app's bottom bar, one list for both bars: the native UITabBar
// (NativeChrome.tsx) and the HTML fallback (TabBar.tsx) read it, so they cannot drift.
//
// Zaal, 25 Nov 2026: "one should be my hearths, and other should be my sparkz at the
// bottom". Zaal, 24 Dec 2026, asked whether Listen should be a fifth tab or replace
// My Sparkz: "Yes, fifth tab." (ORD-2570). Five tabs: Home, Listen, My Hearths,
// My Sparkz, Me. Five is the most an iPhone tab bar shows, so this is the last spot.
//
// Listen is the page the website already has at /explore?music=1, not a new page. Plain
// Explore is still not a tab; it is reached from Home, and Explore and Hearth pages
// (/c/...) keep Home selected.
//
// Word note: here a Spark is a thing on a Hearth (a bounty, a token, a boost, an event),
// Zaal's meaning. Older code sometimes calls a whole Hearth a "spark" (hearths.status
// 'spark', YourSparks.tsx, /api/capsules/create-spark); that is not what My Sparkz lists.

export type AppTab = {
  id: "home" | "listen" | "hearths" | "sparkz" | "me";
  title: string;
  href: string;
  /** SF Symbol names for the native bar. */
  symbol: string;
  selected: string;
};

/** Listen's address. The page reads music=1 (explore/page.tsx); the path alone is Explore. */
export const LISTEN_HREF = "/explore?music=1";

export const APP_TABS: readonly AppTab[] = [
  { id: "home", title: "Home", href: "/", symbol: "house", selected: "house.fill" },
  { id: "listen", title: "Listen", href: LISTEN_HREF, symbol: "music.note", selected: "music.note" },
  { id: "hearths", title: "My Hearths", href: "/my-hearths", symbol: "flame", selected: "flame.fill" },
  { id: "sparkz", title: "My Sparkz", href: "/my-sparkz", symbol: "sparkles", selected: "sparkles" },
  { id: "me", title: "Me", href: "/profile", symbol: "person.crop.circle", selected: "person.crop.circle.fill" },
];

function trim(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

function under(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * True on Listen: /explore with exactly one music=1 after the "?", the same rule the page
 * uses to show the songs. Anything else on /explore is plain Explore.
 */
export function isListen(pathname: string, search = ""): boolean {
  if (trim(pathname) !== "/explore") return false;
  try {
    const music = new URLSearchParams(search).getAll("music");
    return music.length === 1 && music[0] === "1";
  } catch {
    return false;
  }
}

/**
 * The tab that is selected for a route. search is the part after the "?" (with or without
 * the "?"): the path alone cannot tell Listen from Explore. Anything not owned by another
 * tab is Home.
 */
export function tabFor(pathname: string, search = ""): AppTab {
  if (isListen(pathname, search)) return APP_TABS.find((t) => t.id === "listen") ?? APP_TABS[0];
  return (
    APP_TABS.find((t) => t.id !== "home" && t.id !== "listen" && under(pathname, t.href)) ?? APP_TABS[0]
  );
}

/**
 * True when the route is exactly a tab's own page, not a page under it. The back arrow
 * hides there, and tapping the lit tab scrolls up and loads nothing.
 */
export function onTabPage(pathname: string, search = ""): boolean {
  if (isListen(pathname, search)) return true;
  const path = trim(pathname);
  // Plain Explore shares Listen's path and is not a tab.
  return APP_TABS.some((t) => t.id !== "listen" && t.href === path);
}
