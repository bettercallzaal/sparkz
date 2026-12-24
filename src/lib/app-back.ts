// The iPhone app's back arrow (ORD-2570, AppBack.tsx). Plain functions, so the rule
// "the arrow never does nothing" has a test.

import { APP_TABS } from "./app-tabs";

/** How long to wait for the address to change before going Home instead. */
export const BACK_WAIT_MS = 300;

/** The arrow shows on every page that is not exactly a tab (Home, My Hearths, My Sparkz, Me). */
export function showsAppBack(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return !APP_TABS.some((t) => t.href === path);
}

export type BackDeps = {
  /** The full address now. */
  href: () => string;
  /** One step back in history (router.back). */
  back: () => void;
  /** Go to Home (router.push("/")). */
  home: () => void;
  /** False when the browser says nothing of ours is behind; undefined when it cannot say. */
  canGoBack?: boolean;
  wait?: (fn: () => void, ms: number) => void;
};

/**
 * Go back one page. With nothing behind (opened from a link, or reopened on the saved
 * page) going back does nothing, and history.length cannot tell, because it does not
 * shrink. So: if the address is still the same after a moment, go Home.
 */
export function goBackOrHome(deps: BackDeps): void {
  if (deps.canGoBack === false) {
    deps.home();
    return;
  }
  const before = deps.href();
  deps.back();
  const wait = deps.wait ?? ((fn, ms) => void setTimeout(fn, ms));
  wait(() => {
    if (deps.href() === before) deps.home();
  }, BACK_WAIT_MS);
}
