"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { goBackOrHome, showsAppBack } from "@/lib/app-back";

// Back arrow for the iPhone app, on every page that is not a tab. Hidden on the website:
// "hidden" here, shown only under html[data-shell="ios"] by the .app-only rule in
// shell.css. Not named BackButton: that is "Back this song" in SongchainnSongs.tsx.
//
// Listen (/explore?music=1) is a tab and plain /explore is not, so the arrow needs the part
// after the "?". Reading it has to sit inside Suspense, or a page built ahead of time fails
// the build. Until it is read the arrow is drawn for the path alone, which is right on
// every page built ahead of time: /explore is never one.
function Arrow({ search }: { search: string }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  if (!showsAppBack(pathname, search)) return null;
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

function ArrowForRoute() {
  return <Arrow search={useSearchParams().toString()} />;
}

export default function AppBack() {
  return (
    <Suspense fallback={<Arrow search="" />}>
      <ArrowForRoute />
    </Suspense>
  );
}
