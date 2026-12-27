"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { APP_TABS, onTabPage, tabFor } from "@/lib/app-tabs";

// Native iOS chrome for the iPhone app: a real UITabBar drawn by the system
// (@capgo/capacitor-native-navigation) instead of the HTML tab bar, plus native
// pull-to-refresh on Home and Explore. Nothing here runs on the website: the plugin
// is loaded only when Capacitor reports a native platform, and the HTML TabBar stays
// as the fallback until the native bar is up (html[data-native-chrome] hides it).
//
// Insets: the plugin writes --cap-native-navigation-bottom on <html>; shell.css uses
// it for the body padding so content never sits under the bar.
//
// Not done here on purpose: a native navbar. The web Header carries sign-in, the
// avatar and the menu, so a native title bar on top of it would be two headers.
// Decide that after seeing this build on a phone.

// The tab list lives in lib/app-tabs.ts, shared with the HTML TabBar so the two bars
// always match: Home, Listen, My Hearths, My Sparkz, Me. Listen is /explore?music=1, so a
// route here is the path and the part after the "?". Plain Explore and Hearth pages sit
// under Home, so Home stays selected there.
const TABS = APP_TABS;

function cssColor(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v.startsWith("#") ? v : fallback;
  } catch {
    return fallback;
  }
}

// Select the tab for a route and turn pull-to-refresh on or off for it.
async function syncRoute(pathname: string, search: string) {
  const { NativeNavigation } = await import("@capgo/capacitor-native-navigation");
  await NativeNavigation.setTabbar({
    tabs: TABS.map((t) => ({
      id: t.id,
      title: t.title,
      icon: { ios: { sfSymbol: t.symbol } },
      selectedIcon: { ios: { sfSymbol: t.selected } },
    })),
    selectedId: tabFor(pathname, search).id,
  });
  const refreshable = pathname === "/" || pathname.startsWith("/explore");
  await NativeNavigation.setPullToRefresh({ enabled: refreshable });
}

function Chrome() {
  const pathname = usePathname() || "/";
  const search = useSearchParams().toString();
  const router = useRouter();
  const ready = useRef(false);
  const pathRef = useRef(pathname);
  const searchRef = useRef(search);
  useEffect(() => {
    pathRef.current = pathname;
    searchRef.current = search;
  }, [pathname, search]);

  // Mount once: configure, draw the tab bar, wire the listeners.
  useEffect(() => {
    let native = false;
    try {
      native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
    } catch {
      native = false;
    }
    if (!native) return;

    let cancelled = false;
    const handles: { remove: () => Promise<void> }[] = [];

    (async () => {
      const { NativeNavigation } = await import("@capgo/capacitor-native-navigation");
      if (cancelled) return;

      const colors = {
        tint: cssColor("--accent", "#e8c66a"),
        inactiveTint: cssColor("--muted", "#a29a88"),
        background: cssColor("--background", "#0a0908"),
      };

      await NativeNavigation.configure({ enabled: true, contentInsetMode: "css", colors });
      await NativeNavigation.setTabbar({
        tabs: TABS.map((t) => ({
          id: t.id,
          title: t.title,
          icon: { ios: { sfSymbol: t.symbol } },
          selectedIcon: { ios: { sfSymbol: t.selected } },
        })),
        selectedId: tabFor(pathRef.current, searchRef.current).id,
        colors,
      });
      document.documentElement.dataset.nativeChrome = "1";
      ready.current = true;
      // The route effect below skips until the bar is ready. Run it once now, for the page
      // the app is on by now: reopening the saved page (useLastPage.ts) can change the
      // page while the bar is still being drawn, and the first page never got its
      // pull-to-refresh setting.
      await syncRoute(pathRef.current, searchRef.current).catch(() => {});

      handles.push(
        await NativeNavigation.addListener("tabSelect", (e) => {
          const t = TABS.find((x) => x.id === e.id);
          if (!t) return;
          // Already on that tab's own page: scroll up, load nothing. Listen shares its
          // path with Explore, so the lit tab is checked as well as the page.
          const p = pathRef.current;
          const q = searchRef.current;
          if (onTabPage(p, q) && tabFor(p, q).id === t.id) {
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
          }
          router.push(t.href);
        }),
      );

      handles.push(
        await NativeNavigation.addListener("pullToRefresh", () => {
          // /explore fetches on the client, so only a reload brings fresh rows.
          if (pathRef.current.startsWith("/explore")) {
            window.location.reload();
            return;
          }
          router.refresh();
          window.setTimeout(() => {
            NativeNavigation.endPullToRefresh().catch(() => {});
          }, 700);
        }),
      );
    })().catch(() => {
      // Plugin missing in this build (older TestFlight): the HTML tab bar stays.
    });

    return () => {
      cancelled = true;
      for (const h of handles) h.remove().catch(() => {});
    };
    // router is stable; pathname is read through pathRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the selected tab and pull-to-refresh in step with the route.
  useEffect(() => {
    if (!ready.current) return;
    syncRoute(pathname, search).catch(() => {});
  }, [pathname, search]);

  return null;
}

// Reading the part after the "?" has to sit inside Suspense, or a page built ahead of time
// fails the build. Nothing is drawn here, so there is nothing to show while it waits.
export default function NativeChrome() {
  return (
    <Suspense fallback={null}>
      <Chrome />
    </Suspense>
  );
}
