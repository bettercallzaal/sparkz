// Usage counts for Sparkz (ORD-1045 item 3): sign-ups, returning visitors, Hearth views
// and backs, sent to Vercel Web Analytics (no cookies, no personal data).
//
// Off unless NEXT_PUBLIC_SPARKZ_ANALYTICS=1. Never sent from the iPhone app, or when the
// browser asks not to be tracked (Do Not Track or Global Privacy Control).
//
// No event ever carries an FID, wallet, email, name, IP or account id. Each event has a
// fixed list of allowed props, and anything else handed to buildEvent is dropped, so a
// caller cannot leak an identity by passing the wrong object. This module has no browser
// or server imports, so the tests can run it under node:test.

export type AnalyticsEvent = "sign_up" | "return_visit" | "hearth_view" | "back";
export type EventProps = Record<string, string>;

export interface BuiltEvent {
  name: AnalyticsEvent;
  props: EventProps;
}

export interface TrackContext {
  enabled: boolean;
  optedOut: boolean;
  inShell: boolean;
}

export type Send = (name: AnalyticsEvent, props: EventProps) => void;

// Hearth slugs are public URL parts (/c/<slug>), never a person.
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

const ALLOWED: Record<AnalyticsEvent, Record<string, (v: unknown) => boolean>> = {
  sign_up: { kind: (v) => v === "waitlist" || v === "team" },
  return_visit: {},
  hearth_view: { hearth: (v) => typeof v === "string" && SLUG.test(v) },
  back: {},
};

// The literal process.env.NEXT_PUBLIC_... is what Next.js inlines into the browser bundle.
export function analyticsEnabled(flag: string | undefined = process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS): boolean {
  return flag === "1";
}

export function optedOut(signals: { doNotTrack?: string | null; globalPrivacyControl?: unknown }): boolean {
  const dnt = signals.doNotTrack;
  const gpc = signals.globalPrivacyControl;
  return dnt === "1" || dnt === "yes" || gpc === true || gpc === "1";
}

export function buildEvent(name: AnalyticsEvent, raw: Record<string, unknown> = {}): BuiltEvent {
  const props: EventProps = {};
  for (const [key, valid] of Object.entries(ALLOWED[name])) {
    const value = raw[key];
    if (valid(value)) props[key] = value as string;
  }
  return { name, props };
}

// Returns whether an event was handed to send.
export function emit(
  name: AnalyticsEvent,
  raw: Record<string, unknown>,
  ctx: TrackContext,
  send: Send,
): boolean {
  if (!ctx.enabled || ctx.optedOut || ctx.inShell) return false;
  const event = buildEvent(name, raw);
  send(event.name, event.props);
  return true;
}

// A returning visitor: this device saw Sparkz on an earlier day. The marker is a date kept
// in the browser's own storage and never sent; return_visit fires at most once a day.
export function isReturnVisit(lastSeen: string | null, today: string): boolean {
  return lastSeen !== null && lastSeen !== today;
}

// Page views go out without the query string or hash, which can carry a code or a token.
export function stripUrl(url: string): string {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch {
    return url.split(/[?#]/)[0];
  }
}

// Server side (the boost route): same flag, same opt-outs, read from the request headers.
// The app's WebView appends "SparkzApp" to its user agent (capacitor.config.ts).
export function serverContext(headers: Headers, flag?: string): TrackContext {
  return {
    enabled: analyticsEnabled(flag ?? process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS),
    optedOut: optedOut({ doNotTrack: headers.get("dnt"), globalPrivacyControl: headers.get("sec-gpc") }),
    inShell: (headers.get("user-agent") ?? "").includes("SparkzApp"),
  };
}
