"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import "../pages.css";

// Shared by the My Hearths and My Sparkz tabs: load the signed-in person's list from a
// /api/me route, and when signed out show a plain sign-in prompt with a way to keep
// browsing (App Review browses without signing in, so neither tab is a dead end).

// `meta` is whatever the route sends beside `data` (My Sparkz sends the chip counts).
export type MeListState<T, M = undefined> =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "error" }
  | { kind: "ready"; rows: T[]; meta: M | undefined };

export function useMeList<T, M = undefined>(url: string): MeListState<T, M> {
  // Each result remembers the url it answers, so a new url (My Sparkz's filter chips)
  // reads as loading until its own answer arrives, never as the old list.
  const [result, setResult] = useState<{ url: string; state: MeListState<T, M> } | null>(null);
  useEffect(() => {
    let alive = true;
    const set = (state: MeListState<T, M>) => alive && setResult({ url, state });
    fetch(url, { credentials: "same-origin" })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 401) return set({ kind: "signed-out" });
        const j = await r.json();
        set(j?.ok ? { kind: "ready", rows: j.data as T[], meta: j.meta as M | undefined } : { kind: "error" });
      })
      .catch(() => set({ kind: "error" }));
    return () => {
      alive = false;
    };
  }, [url]);
  return result && result.url === url ? result.state : { kind: "loading" };
}

export function MeListHeader({ title, blurb }: { title: string; blurb: string }) {
  return (
    <header>
      <h1>{title}</h1>
      <p className="pg-lead">{blurb}</p>
    </header>
  );
}

export function SignInPrompt({ what }: { what: string }) {
  return (
    <section className="mine-empty" data-testid="sign-in-prompt">
      <p>Sign in to see {what}.</p>
      <div>
        <Link href="/profile" className="btn-spark">
          Sign in
        </Link>
        <Link href="/explore" className="pg-btn">
          Look around first
        </Link>
      </div>
    </section>
  );
}

export function LoadError() {
  return (
    <p className="pg-lead">
      This did not load. Pull down or reopen the tab to try again.
    </p>
  );
}
