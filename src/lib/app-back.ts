// The iPhone app's back arrow (ORD-2570, AppBack.tsx). Plain functions, so the rule
// "the arrow never does nothing" has a test.

import { onTabPage } from "./app-tabs";

/** How long to wait for the address to change before going Home instead. */
export const BACK_WAIT_MS = 300;
/** How many times to look when the browser says a page of ours is behind: it may need a full load. */
export const BACK_SLOW_CHECKS = 12;

/**
 * The arrow shows on every page that is not exactly a tab (Home, Listen, My Hearths,
 * My Sparkz, Me). search is the part after the "?": Listen is /explore?music=1, a tab, and
 * plain /explore is not, so it keeps its arrow.
 */
export function showsAppBack(pathname: string, search = ""): boolean {
  return !onTabPage(pathname, search);
}

export type BackDeps = {
  /** The full address now. */
  href: () => string;
  /** One step back in history (router.back). */
  back: () => void;
  /** Go to Home (router.push("/")). */
  home: () => void;
  /** False when the browser says nothing of ours is behind, true when a page is; undefined when it cannot say. */
  canGoBack?: boolean;
  wait?: (fn: () => void, ms: number) => void;
};

/**
 * Go back one page. With nothing behind (opened from a link, or reopened on the saved
 * page) going back does nothing, and history.length cannot tell, because it does not
 * shrink. So: if the address is still the same after a moment, go Home. When the browser
 * says a page is behind, it looks again for a few seconds, so a slow page is not cut off
 * by Home. It stops looking as soon as the address has changed.
 */
export function goBackOrHome(deps: BackDeps): void {
  if (deps.canGoBack === false) {
    deps.home();
    return;
  }
  const before = deps.href();
  deps.back();
  const wait = deps.wait ?? ((fn, ms) => void setTimeout(fn, ms));
  const look = (left: number): void => {
    wait(() => {
      if (deps.href() !== before) return;
      if (left > 1) look(left - 1);
      else deps.home();
    }, BACK_WAIT_MS);
  };
  look(deps.canGoBack === true ? BACK_SLOW_CHECKS : 1);
}
