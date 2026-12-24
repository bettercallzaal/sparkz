import type { Metadata } from "next";
import Link from "next/link";
import Flame from "./_components/Flame";
import ForgetLastPage from "./_components/ForgetLastPage";

// Without this the 404 page inherits the home page title and description from the root
// layout. The layout title template adds " - Sparkz".
export const metadata: Metadata = {
  title: "Page not found",
  description: "That page does not exist. Find a Hearth to back, or head back home.",
};

export default function NotFound() {
  return (
    // data-not-found and ForgetLastPage: the app does not keep this page as the one to
    // reopen (useLastPage.ts).
    <main data-not-found className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <ForgetLastPage />
      <Flame className="h-16 w-16 flame-live" />
      <h1 className="mt-6 text-4xl font-bold tracking-tight">This spark fizzled.</h1>
      <p className="mt-3 text-muted">
        That page does not exist - but plenty of Hearths do. Go find one.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link href="/" className="btn-spark rounded-lg px-5 py-2.5 text-sm">
          Back home
        </Link>
        <Link
          href="/explore"
          className="rounded-lg border border-border px-5 py-2.5 text-sm text-muted hover:text-foreground"
        >
          Explore Hearths
        </Link>
      </div>
    </main>
  );
}
