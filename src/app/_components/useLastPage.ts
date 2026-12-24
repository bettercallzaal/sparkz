"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LAST_PAGE_KEY, LAUNCH_KEY, forgetLastPage, pageAction } from "@/lib/last-page";

// Save the page the app is on, and reopen it on a fresh start. The rules are plain
// functions in lib/last-page.ts; this only reads the browser and does what they say.
// Called by NativeShell with isShell, so the website saves and restores nothing.

// True once per launch: a new app start, or a new tab, has an empty sessionStorage.
function firstPageOfLaunch(): boolean {
  try {
    if (window.sessionStorage.getItem(LAUNCH_KEY)) return false;
    window.sessionStorage.setItem(LAUNCH_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

// Returns the address to reopen, when there is one. Otherwise saves or forgets.
function track(shell: boolean, firstPage: boolean): string | null {
  try {
    const action = pageAction({
      shell,
      firstPage,
      // window.location, not usePathname: it carries ?music=1 and what a tapped link added.
      page: window.location,
      saved: shell ? window.localStorage.getItem(LAST_PAGE_KEY) : null,
      notFound: !!document.querySelector("[data-not-found]"),
      now: Date.now(),
    });
    if (action.do === "restore") return action.path;
    if (action.do === "save") window.localStorage.setItem(LAST_PAGE_KEY, action.record);
    if (action.do === "forget") forgetLastPage();
  } catch {
    // storage blocked: nothing is saved, the app opens on Home as before
  }
  return null;
}

export function useLastPage(isShell: () => boolean) {
  const pathname = usePathname();
  const router = useRouter();

  // Every page change. Only the first page of a launch may reopen the saved one, so
  // tapping the Home tab later stays on Home.
  useEffect(() => {
    const shell = isShell();
    const target = track(shell, shell && firstPageOfLaunch());
    if (target) router.replace(target);
    // isShell and router are stable; this runs once per page change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // The app going to the background is the last moment before iOS may clear it.
  useEffect(() => {
    if (!isShell()) return;
    const save = () => void track(true, false);
    const hidden = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", save);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
