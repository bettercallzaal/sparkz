"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { canTrack, trackEvent } from "@/lib/analytics-client";
import { isReturnVisit, stripUrl } from "@/lib/analytics";

// Vercel Web Analytics page views plus the return_visit event (lib/analytics.ts). Renders
// nothing unless NEXT_PUBLIC_SPARKZ_ANALYTICS=1, outside the iPhone app, with no Do Not
// Track or Global Privacy Control signal.
const SEEN_KEY = "sparkz-last-visit";

const noop = () => () => {};

function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: stripUrl(event.url) };
}

export default function UsageAnalytics() {
  // False on the server and during hydration, so the markup matches.
  const on = useSyncExternalStore(noop, canTrack, () => false);

  useEffect(() => {
    if (!on) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const last = localStorage.getItem(SEEN_KEY);
      if (isReturnVisit(last, today)) trackEvent("return_visit");
      if (last !== today) localStorage.setItem(SEEN_KEY, today);
    } catch {
      // Storage blocked (private mode): no return_visit, nothing else changes.
    }
  }, [on]);

  return on ? <Analytics beforeSend={beforeSend} /> : null;
}
