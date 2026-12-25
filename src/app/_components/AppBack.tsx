"use client";

import { usePathname, useRouter } from "next/navigation";
import { goBackOrHome, showsAppBack } from "@/lib/app-back";

// Back arrow for the iPhone app, on every page that is not a tab. Hidden on the website:
// "hidden" here, shown only under html[data-shell="ios"] by the .app-only rule in
// shell.css. Not named BackButton: that is "Back this song" in SongchainnSongs.tsx.
export default function AppBack() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  if (!showsAppBack(pathname)) return null;
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() =>
        goBackOrHome({
          href: () => window.location.href,
          back: () => router.back(),
          home: () => router.push("/"),
          canGoBack: (window as { navigation?: { canGoBack?: boolean } }).navigation?.canGoBack,
        })
      }
      className="app-only -ml-2 -mr-3 hidden h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted active:text-foreground"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}
