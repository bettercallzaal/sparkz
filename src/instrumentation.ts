import { crashEnabled, serverDsn } from "@/lib/crash";

// Server crash tracking (ORD-1045 item 4). No SPARKZ_SENTRY_DSN means nothing is loaded.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !crashEnabled(serverDsn())) return;
  const { loadServerSentry } = await import("@/lib/crash-server");
  await loadServerSentry();
}

export async function onRequestError(...args: unknown[]): Promise<void> {
  if (!crashEnabled(serverDsn())) return;
  const { reportRequestError } = await import("@/lib/crash-server");
  await reportRequestError(...(args as Parameters<typeof reportRequestError>));
}
