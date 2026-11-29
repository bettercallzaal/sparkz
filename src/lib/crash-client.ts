"use client";

import { clientDsn, crashEnabled, sentryOptions } from "@/lib/crash";

// Browser side of lib/crash.ts. Loads the SDK by dynamic import only when
// NEXT_PUBLIC_SPARKZ_SENTRY_DSN is set. No replay integration is added.
let started = false;

export function initClientCrashReporting(dsn: string | undefined = clientDsn()): void {
  if (started || !crashEnabled(dsn)) return;
  started = true;
  void import("@sentry/nextjs")
    .then((sentry) => sentry.init(sentryOptions(dsn as string)))
    .catch(() => {
      // Crash tracking must never break the page.
    });
}
