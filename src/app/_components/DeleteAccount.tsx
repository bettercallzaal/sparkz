"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { currentBackerIds, signOut } from "@/lib/auth-session-client";
import { isShell } from "./NativeShell";

// "Delete your Sparkz data" on Me (Zaal, 23 Nov, ORD-376: Sparkz keeps no account, so
// the feature is named for what it removes), with one confirm step in a bottom sheet (App Store guideline
// 5.1.1(v): deletion inside the app). POST /api/account/delete does the work; when the
// person still owns an awake Hearth it answers 409 with those Hearths, and the sheet
// links each one to its Manage page so they can give it away or put it to sleep.
//
// On the website the person emails us instead (Zaal, 1 Jan: "make it so that you have to
// email to do this for now"). The iPhone and Android apps keep the button, because Apple
// asks for deletion inside the app.
const EMAIL = "info@thezao.com";
// The words of the email, with the ids this person is signed in with, so we can find the
// right data. They see it all before they send it.
const mailto = (ids: string[]) =>
  `mailto:${EMAIL}?subject=${encodeURIComponent("Delete my Sparkz data")}&body=${encodeURIComponent(
    `Please delete my Sparkz data.\n\nI am signed in to Sparkz as: ${ids.join(", ") || "(your Farcaster name, wallet or sign-in email)"}\n`,
  )}`;

type Blocking = { slug: string; name: string };

export default function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<Blocking[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  // Read only once the sheet is open, so the server and the browser draw the same page first.
  const byEmail = open && !isShell();

  function show() {
    setOpen(true);
    if (!isShell()) void currentBackerIds().then((found) => setIds(found ?? []));
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    setBlocking([]);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: "delete" }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string; hearths?: Blocking[] }
        | null;
      if (res.ok && json?.ok) {
        await signOut().catch(() => undefined);
        // Reload, like Sign out on this page: auth-kit keeps its own browser state, and
        // only a reload clears it. Me then shows the signed-out Sign in screen.
        window.location.reload();
        return;
      }
      setError(json?.error ?? "Could not delete your Sparkz data. Try again.");
      if (Array.isArray(json?.hearths)) setBlocking(json.hearths);
    } catch {
      setError("Could not reach Sparkz. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg px-4 text-sm text-red-400 hover:text-red-300 active:bg-white/10"
      >
        Delete your Sparkz data
      </button>

      {/* On the body: a settings pane moves with a transform, which would hold a fixed sheet inside it. */}
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="delete-account-title">
          <button
            type="button"
            aria-label="Cancel"
            className="absolute inset-0 bg-black/70"
            onClick={() => !busy && setOpen(false)}
          />
          <div className="relative max-h-[100dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border-t border-border bg-card p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <h2 id="delete-account-title" className="text-base font-semibold">
              Delete your Sparkz data?
            </h2>
            <p className="mt-2 text-sm text-muted">
              Sparkz keeps no account. This removes what Sparkz stores about you: your team
              sign-ups, the reports you filed, the people you blocked, your name on any Spark you
              lit, the email and IP hash saved when you opened a Hearth, and anything on Sparkz
              that links your boosts and backings to you. Your
              on-chain records and your wallet stay as they are. Hearths you own must be given to
              someone or put to sleep first. Your Farcaster account is not touched. This cannot
              be undone.
            </p>
            {byEmail && (
              <p className="mt-3 text-sm">
                To have it deleted, email{" "}
                <span className="select-all font-medium [overflow-wrap:anywhere]">{EMAIL}</span>. Say which Farcaster
                name, wallet or email you sign in with, so we delete the right data.
              </p>
            )}

            {error && (
              <p className="mt-3 text-sm text-red-400" role="alert">
                {error}
              </p>
            )}
            {blocking.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {blocking.map((h) => (
                  <li key={h.slug}>
                    <Link href={`/c/${h.slug}/settings`} className="underline">
                      {h.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {byEmail ? (
              <a
                href={mailto(ids)}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-red-400 bg-red-950/60 px-4 text-sm font-medium text-red-200"
              >
                Write the email
              </a>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={confirm}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-red-400 bg-red-950/60 px-4 text-sm font-medium text-red-200 disabled:opacity-60"
              >
                {busy ? "Deleting..." : "Delete my Sparkz data"}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm text-muted"
            >
              Cancel
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
