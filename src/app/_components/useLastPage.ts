"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { trackPage } from "@/lib/last-page";

// Save the page the app is on, and reopen it on a fresh start. The rules are plain
// functions in lib/last-page.ts; this only hands them the browser and goes where they say.
// Called by NativeShell with isShell, so the website saves and restores nothing.

// Returns the address to reopen, when there is one. Otherwise saves or forgets.
function track(shell: boolean, background: boolean): string | null {
  return trackPage(
    {
      shell,
      // window.location, not usePathname: it carries ?music=1 and what a tapped link added.
      page: window.location,
      local: () => window.localStorage,
      session: () => window.sessionStorage,
      notFound: !!document.querySelector("[data-not-found]"),
      loading: !!document.querySelector("[data-page-loading]"),
      now: Date.now(),
    },
    background,
  );
}

export function useLastPage(isShell: () => boolean) {
  const pathname = usePathname();
  const router = useRouter();

  // Every page change. Only the first page of a launch may reopen the saved one, so
  // tapping the Home tab later stays on Home. The saved page is already forgotten when
  // this goes to it, and arriving there does not save it again.
  useEffect(() => {
    const target = track(isShell(), false);
    if (target) router.replace(target);
    // isShell and router are stable; this runs once per page change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // The app going to the background is the last moment before iOS may clear it. A page
  // that crashed has taken this hook down with it, so only a page that is up is saved here.
  useEffect(() => {
    if (!isShell()) return;
    const save = () => void track(true, true);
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
