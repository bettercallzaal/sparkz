import { APP_TABS, tabFor } from "./app-tabs";

// The iPhone app's own tab bar is drawn above the page, so anything that fills the screen
// (the full player, SongSheet.tsx) has to hide it first. The plugin wants the same tabs and
// selected tab again, and `animated`: without it the bar is taken down instead of hidden.

/** The tabs in the shape the plugin takes. Shared with NativeChrome.tsx. */
export const nativeTabs = () =>
  APP_TABS.map((t) => ({
    id: t.id,
    title: t.title,
    icon: { ios: { sfSymbol: t.symbol } },
    selectedIcon: { ios: { sfSymbol: t.selected } },
  }));

export async function hideNativeTabBar(hidden: boolean): Promise<void> {
  // Set by NativeChrome.tsx once the bar is up. The website and older builds stop here.
  if (!document.documentElement.dataset.nativeChrome) return;
  try {
    const { NativeNavigation } = await import("@capgo/capacitor-native-navigation");
    await NativeNavigation.setTabbar({
      tabs: nativeTabs(),
      selectedId: tabFor(window.location.pathname).id,
      hidden, animated: true,
    });
  } catch {
    // The player keeps its buttons clear of the bar, so it still works with the bar up.
  }
}
