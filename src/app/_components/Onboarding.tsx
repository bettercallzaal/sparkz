"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { KeyboardEvent } from "react";
import Link from "next/link";
import Flame from "./Flame";
import {
  ONBOARDING_CLOSED,
  ONBOARDING_SCREENS,
  markOnboardingSeen,
  onOnboardingRequest,
  onboardingReducer,
  requestOnboarding,
  shouldShowOnboarding,
  type SeenStore,
} from "@/lib/onboarding";

// First-run intro: three short screens, once per device, skippable on every screen, and
// re-opened from Me with OnboardingReopen. Rules and copy live in lib/onboarding.ts.
// Mounted once in the root layout. No animation of its own, so reduced motion needs no
// special case; the dialog is a bottom sheet on phones (like DeleteAccount) and padded
// for the iPhone home indicator.

function browserStore(): SeenStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Onboarding() {
  const [state, dispatch] = useReducer(onboardingReducer, ONBOARDING_CLOSED);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // First visit opens it; the Me row opens it again. Runs after mount, so the server
  // render and the first client render agree (both render nothing).
  useEffect(() => {
    if (shouldShowOnboarding(browserStore())) dispatch({ type: "open" });
    return onOnboardingRequest(window, () => dispatch({ type: "open" }));
  }, []);

  // While open, give focus back to whatever had it once the intro closes.
  useEffect(() => {
    if (!state.open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => before?.focus();
  }, [state.open]);

  // Each screen moves focus to its heading, so a screen reader reads the new screen.
  useEffect(() => {
    if (state.open) headingRef.current?.focus();
  }, [state.open, state.step]);

  // Skip, Done, Escape and the link out all count as seen.
  const close = useCallback(() => {
    markOnboardingSeen(browserStore());
    dispatch({ type: "close" });
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    // Keep Tab inside the dialog.
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === headingRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!state.open) return null;
  const screen = ONBOARDING_SCREENS[state.step];
  const total = ONBOARDING_SCREENS.length;
  const isLast = state.step === total - 1;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      aria-describedby="onboarding-body"
      onKeyDown={onKeyDown}
    >
      <div aria-hidden className="absolute inset-0 bg-black/80" />
      <div className="relative w-full max-w-lg rounded-t-2xl border border-border bg-card p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:rounded-2xl sm:pb-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted">
            {state.step + 1} of {total}
          </p>
          <button
            type="button"
            onClick={close}
            className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-muted hover:text-foreground"
          >
            Skip
          </button>
        </div>

        <Flame className="mt-2 h-9 w-9" />
        <h2
          id="onboarding-title"
          ref={headingRef}
          tabIndex={-1}
          className="mt-3 text-xl font-bold tracking-tight focus:outline-none"
        >
          {screen.title}
        </h2>
        <div id="onboarding-body" className="mt-2 space-y-2 text-sm leading-relaxed text-muted">
          {screen.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>

        <div aria-hidden className="mt-5 flex gap-1.5">
          {ONBOARDING_SCREENS.map((s, i) => (
            <span
              key={s.title}
              className={`h-1.5 flex-1 rounded-full ${i <= state.step ? "bg-accent" : "bg-border"}`}
            />
          ))}
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          {state.step > 0 && (
            <button
              type="button"
              onClick={() => dispatch({ type: "back" })}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-5 text-sm hover:border-accent"
            >
              Back
            </button>
          )}
          {isLast ? (
            <>
              <Link
                href="/explore"
                onClick={close}
                className="btn-spark inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-5 text-sm"
              >
                See the Hearths
              </Link>
              <button
                type="button"
                onClick={close}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-5 text-sm hover:border-accent"
              >
                Done
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => dispatch({ type: "next" })}
              className="btn-spark inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-5 text-sm"
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The row on Me that opens the intro again, styled like the other settings rows. */
export function OnboardingReopen() {
  return (
    <button
      type="button"
      onClick={() => requestOnboarding(window)}
      className="flex min-h-11 w-full items-center justify-between rounded-md px-3 text-left text-sm active:bg-white/10"
    >
      Show the intro again
      <span aria-hidden className="text-muted">&rsaquo;</span>
    </button>
  );
}
