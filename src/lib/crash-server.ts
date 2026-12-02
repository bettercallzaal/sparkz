import { crashEnabled, sentryOptions, serverDsn } from "@/lib/crash";

// Server side of lib/crash.ts. The SDK is loaded by dynamic import, and only when
// SPARKZ_SENTRY_DSN is set, so a deploy without it never loads Sentry or opens a socket.
type Sentry = typeof import("@sentry/nextjs");

let loading: Promise<Sentry | null> | null = null;

export function loadServerSentry(dsn: string | undefined = serverDsn()): Promise<Sentry | null> {
  if (!crashEnabled(dsn)) return Promise.resolve(null);
  loading ??= import("@sentry/nextjs")
    .then((sentry) => {
      sentry.init(sentryOptions(dsn as string));
      return sentry;
    })
    .catch(() => null);
  return loading;
}

// Fire and forget: never awaited by the caller, never throws, so the 500 a route returns is
// the same with Sentry on, off or broken.
export function reportServerError(err: unknown, where: string): void {
  try {
    if (!crashEnabled(serverDsn())) return;
    void loadServerSentry()
      .then((sentry) => {
        sentry?.withScope((scope) => {
          scope.setTag("where", where);
          sentry.captureException(err);
        });
      })
      .catch(() => {});
  } catch {
    // Reporting must never break the request it reports.
  }
}

export async function reportRequestError(
  ...args: Parameters<Sentry["captureRequestError"]>
): Promise<void> {
  try {
    const sentry = await loadServerSentry();
    sentry?.captureRequestError(...args);
  } catch {
    // Same rule: never break the request.
  }
}
