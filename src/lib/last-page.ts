// The iPhone app reopens on the page you were on (ORD-2570). iOS clears the app from
// memory, the shell loads Home again, and the last page was lost. Only the app saves
// anything (NativeShell.tsx calls these behind isShell()); the website never does.
//
// Pure and browser-safe. What is saved is an address and a time, never anything typed.

import { safeReturnPath } from "./return-path";

export const LAST_PAGE_KEY = "sparkz:last-page";
/** Set in sessionStorage on the first page of a launch, so only that page can restore. */
export const LAUNCH_KEY = "sparkz:launched";
/** Set in sessionStorage to the address this launch reopened, until that page is saved again. */
export const REOPENED_KEY = "sparkz:reopened";
export const LAST_PAGE_MAX_AGE_MS = 30 * 60 * 1000;

const BASE = "https://last-page.invalid";
const SLUG = "[A-Za-z0-9][A-Za-z0-9._~-]*";

// An allowed list, not a blocked list: a page that is not named here is never saved. That
// keeps sign-in, Me, admin, Hearth settings and the Discord link page out by default.
const ALLOWED: readonly RegExp[] = [
  new RegExp(`^/c/${SLUG}$`),
  new RegExp(`^/t/${SLUG}$`),
  new RegExp(`^/blog(/${SLUG})?$`),
  /^\/explore$/,
  new RegExp(`^/listen(/${SLUG}){0,2}$`),
  /^\/my-hearths$/,
  /^\/my-sparkz$/,
  /^\/hearths$/,
  /^\/zao$/,
];

/**
 * The address to save for a page, or null when the page must not be saved. Everything
 * after the "?" is dropped, except music=1 on /explore (that is Listen).
 */
export function savablePath(pathname: string, search = ""): string | null {
  if (typeof pathname !== "string" || typeof search !== "string") return null;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path.includes("..") || !ALLOWED.some((re) => re.test(path))) return null;
  let out = path;
  if (path === "/explore") {
    try {
      if (new URLSearchParams(search).get("music") === "1") out = "/explore?music=1";
    } catch {
      // unreadable query: save plain Explore
    }
  }
  return safeReturnPath(out) === out ? out : null;
}

/** The text to keep in localStorage for a page, or null when the page must not be saved. */
export function lastPageRecord(pathname: string, search: string, now: number): string | null {
  const path = savablePath(pathname, search);
  return path ? JSON.stringify({ path, at: now }) : null;
}

/**
 * The saved address, if it is still good: readable, under 30 minutes old, a same-site
 * path (safeReturnPath) and still on the allowed list. Anything else is null.
 */
export function readLastPage(raw: unknown, now: number): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 600) return null;
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!saved || typeof saved !== "object") return null;
  const { path, at } = saved as { path?: unknown; at?: unknown };
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  const age = now - at;
  if (age < 0 || age >= LAST_PAGE_MAX_AGE_MS) return null;
  const safe = safeReturnPath(path);
  if (!safe) return null;
  try {
    const url = new URL(safe, BASE);
    if (url.hash) return null;
    return savablePath(url.pathname, url.search) === safe ? safe : null;
  } catch {
    return null;
  }
}

/**
 * True when a launch landed on plain Home, the only page a saved one may replace. A
 * tapped link to any other page, or Home with anything after the "?" or "#" besides the
 * layout check's own shell=, wins over the saved page.
 */
export function isPlainHome(pathname: string, search = "", hash = ""): boolean {
  if (pathname !== "/") return false;
  if (hash && hash !== "#") return false;
  try {
    for (const key of new URLSearchParams(search).keys()) if (key !== "shell") return false;
  } catch {
    return false;
  }
  return true;
}

export type PageAction =
  | { do: "nothing" }
  | { do: "restore"; path: string }
  | { do: "save"; record: string }
  | { do: "forget" };

/**
 * What to do on a page. Outside the app: nothing, ever. On the first page of a launch,
 * plain Home with a good saved page reopens it. Otherwise the page is saved, or the saved
 * one is forgotten: Home, a page off the allowed list and the not-found page all clear it.
 *
 * Only a page that is alive is saved. The page this launch reopened is not saved when the
 * app arrives on it, because it may still crash; it is saved when the app goes to the
 * background while the page is up. A page still on its loading screen is never saved from
 * the background.
 */
export function pageAction(ctx: {
  shell: boolean;
  firstPage: boolean;
  page: { pathname: string; search?: string; hash?: string };
  saved: unknown;
  notFound: boolean;
  /** The loading screen is showing (data-page-loading). */
  loading?: boolean;
  /** The app is going to the background, not changing page. */
  background?: boolean;
  /** The address this launch reopened and has not saved again yet. */
  reopened?: unknown;
  now: number;
}): PageAction {
  if (!ctx.shell) return { do: "nothing" };
  const { pathname, search = "", hash = "" } = ctx.page;
  if (ctx.firstPage && isPlainHome(pathname, search, hash)) {
    const path = readLastPage(ctx.saved, ctx.now);
    // Whoever goes there forgets it first (trackPage), so a page that crashes is reopened
    // once at most.
    if (path) return { do: "restore", path };
  }
  const record = ctx.notFound ? null : lastPageRecord(pathname, search, ctx.now);
  if (!record) return { do: "forget" };
  if (ctx.background && ctx.loading) return { do: "nothing" };
  if (!ctx.background && savablePath(pathname, search) === ctx.reopened) return { do: "nothing" };
  return { do: "save", record };
}

type Store = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/**
 * Read the two stores, do what pageAction says, and return the address to reopen when
 * there is one. local and session are functions because reading window.localStorage can
 * itself throw; with storage blocked nothing is saved and the app opens on Home as before.
 * A new app start has an empty session store, which is how the first page is known.
 */
export function trackPage(
  env: {
    shell: boolean;
    page: { pathname: string; search?: string; hash?: string };
    local: () => Store;
    session: () => Store;
    notFound: boolean;
    loading: boolean;
    now: number;
  },
  background = false,
): string | null {
  if (!env.shell) return null;
  try {
    const session = env.session();
    let firstPage = false;
    if (!background && !session.getItem(LAUNCH_KEY)) {
      session.setItem(LAUNCH_KEY, "1");
      firstPage = true;
    }
    const local = env.local();
    const action = pageAction({
      shell: true,
      firstPage,
      page: env.page,
      saved: local.getItem(LAST_PAGE_KEY),
      notFound: env.notFound,
      loading: env.loading,
      background,
      reopened: session.getItem(REOPENED_KEY),
      now: env.now,
    });
    if (action.do === "restore") {
      // Forgotten before going there, and marked so that arriving does not save it again.
      local.removeItem(LAST_PAGE_KEY);
      session.setItem(REOPENED_KEY, action.path);
      return action.path;
    }
    if (action.do === "save") {
      local.setItem(LAST_PAGE_KEY, action.record);
      session.removeItem(REOPENED_KEY);
    }
    if (action.do === "forget") local.removeItem(LAST_PAGE_KEY);
  } catch {
    // storage blocked: nothing is saved, the app opens on Home as before
  }
  return null;
}

/** Forget the saved page: on sign out, on Home, and on any page that is not saved. */
export function forgetLastPage(): void {
  try {
    window.localStorage.removeItem(LAST_PAGE_KEY);
  } catch {
    // no storage (private mode, or not a browser): nothing was saved either
  }
}
