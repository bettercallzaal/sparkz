import { track } from "@vercel/analytics/server";
import { emit, serverContext, type AnalyticsEvent, type EventProps } from "@/lib/analytics";

// Server side of lib/analytics.ts, for events only a route can confirm (a back that was
// actually stored). Vercel's server track() forwards the request's cookie and IP when it
// is handed the request, so it is handed only the user agent: no session cookie and no IP
// leave Sparkz with an event.
type ServerSend = (name: AnalyticsEvent, props: EventProps, userAgent: string) => Promise<void>;

const vercelSend: ServerSend = (name, props, userAgent) =>
  track(name, props, { headers: { "user-agent": userAgent } });

let sendImpl: ServerSend = vercelSend;

export function setServerSendForTests(fn: ServerSend | null): void {
  sendImpl = fn ?? vercelSend;
}

export async function trackServerEvent(
  name: AnalyticsEvent,
  headers: Headers,
  raw: Record<string, unknown> = {},
): Promise<void> {
  try {
    const pending: Promise<void>[] = [];
    const userAgent = headers.get("user-agent") ?? "";
    emit(name, raw, serverContext(headers), (n, p) => {
      pending.push(sendImpl(n, p, userAgent));
    });
    await Promise.all(pending);
  } catch (err: unknown) {
    // Counting must never fail the request it counts.
    console.error("analytics.trackServerEvent", err instanceof Error ? err.message : "unknown error");
  }
}
