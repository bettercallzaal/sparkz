"use client";

import { track } from "@vercel/analytics";
import { isShell } from "@/app/_components/NativeShell";
import { analyticsEnabled, emit, optedOut, type AnalyticsEvent, type TrackContext } from "@/lib/analytics";

// Browser side of lib/analytics.ts. The gate (flag, opt-outs, iPhone app) and the prop
// allowlist live there; this file only reads the browser's signals and calls Vercel.

export function clientContext(): TrackContext {
  if (typeof window === "undefined") return { enabled: false, optedOut: true, inShell: false };
  const nav = navigator as Navigator & { globalPrivacyControl?: unknown };
  return {
    enabled: analyticsEnabled(),
    optedOut: optedOut({ doNotTrack: nav.doNotTrack, globalPrivacyControl: nav.globalPrivacyControl }),
    inShell: isShell(),
  };
}

export function canTrack(): boolean {
  const ctx = clientContext();
  return ctx.enabled && !ctx.optedOut && !ctx.inShell;
}

// track() drops an event when Vercel's queue does not exist yet (it is made when the
// <Analytics> script is injected, which can be after a page's first effect). Make the
// same queue first, so an early event waits for the script instead of being lost.
function send(name: AnalyticsEvent, props: Record<string, string>): void {
  window.va =
    window.va ??
    ((...params: unknown[]) => {
      (window.vaq = window.vaq ?? []).push(params as [string, unknown?]);
    });
  track(name, props);
}

export function trackEvent(name: AnalyticsEvent, raw: Record<string, unknown> = {}): void {
  try {
    emit(name, raw, clientContext(), send);
  } catch {
    // Counting must never break the page.
  }
}
