// Crash reports for Sparkz (ORD-1045 item 4), sent to Sentry.
//
// Off unless a DSN is set: NEXT_PUBLIC_SPARKZ_SENTRY_DSN in the browser, SPARKZ_SENTRY_DSN on
// the server. With no DSN the Sentry SDK is never loaded and nothing touches the network.
//
// Nothing personal leaves in a report. scrubEvent runs as Sentry's beforeSend: it drops the
// user, cookies, headers, request bodies and query strings, empties fetch and xhr breadcrumb
// data, and rewrites any FID, wallet, email, or magic-link and OAuth code or state value that
// is left in a message, a stack frame or a tag. This module has no SDK, browser or server
// imports, so the tests can run it under node:test.

export const REDACTED = "[redacted]";

type Json = Record<string, unknown>;

// A DSN is on when it is a non-empty string; the SDK itself rejects a malformed one.
export function crashEnabled(dsn: string | undefined): boolean {
  return typeof dsn === "string" && dsn.trim() !== "";
}

// The two literal reads are what Next.js inlines into the browser bundle.
export function clientDsn(): string | undefined {
  return process.env.NEXT_PUBLIC_SPARKZ_SENTRY_DSN;
}

export function serverDsn(): string | undefined {
  return process.env.SPARKZ_SENTRY_DSN;
}

// URLs go out without the query string or hash, which can carry a code or a token.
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

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const WALLET = /0x[0-9a-fA-F]{40}/g;
// fid=123, fid: 123, "fid":123, FID 123
const FID = /\b(fids?)(["']?\s*[:=]?\s*["']?)\d+/gi;
// A secret-carrying parameter inside a URL or query-like text. Keeps the name, drops the value.
const SECRET_PARAM =
  /([?&;\s"']|^)(code|state|token|magic|otp|nonce|id_token|access_token|refresh_token|auth|key|secret|signature|sig)=[^&\s"'#<>]+/gi;

export function scrubString(value: string): string {
  return value
    .replace(SECRET_PARAM, (_m, lead: string, name: string) => `${lead}${name}=${REDACTED}`)
    .replace(EMAIL, REDACTED)
    .replace(WALLET, REDACTED)
    .replace(FID, (_m, name: string, sep: string) => `${name}${sep}${REDACTED}`);
}

// Object keys whose value is personal or a secret whatever its shape.
const PERSONAL_KEY =
  /^(fid|fids|farcaster_?fid|wallet|wallet_?address|address|email|e_?mail|code|state|token|password|secret|authorization|cookie|cookies|set-cookie|ip|ip_address|user_?id|account_?id)$/i;

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === "string") return scrubString(value);
  if (value === null || typeof value !== "object") return value;
  if (depth > 12) return REDACTED;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  const out: Json = {};
  for (const [key, v] of Object.entries(value as Json)) {
    out[key] = PERSONAL_KEY.test(key) ? REDACTED : scrubValue(v, depth + 1);
  }
  return out;
}

export function scrubBreadcrumb<T extends object>(crumb: T): T {
  const out: Json = { ...(crumb as Json) };
  const category = typeof out.category === "string" ? out.category : "";
  // fetch and xhr crumbs carry the URL, status and sometimes the body; keep none of it.
  if (category === "fetch" || category === "xhr") delete out.data;
  else if (out.data !== undefined) out.data = scrubValue(out.data, 0);
  if (typeof out.message === "string") out.message = scrubString(out.message);
  return out as T;
}

export function scrubEvent<T extends object>(event: T): T {
  const out: Json = { ...(event as Json) };
  delete out.user;
  delete out.server_name;

  if (out.request && typeof out.request === "object") {
    const req = { ...(out.request as Json) };
    delete req.cookies;
    delete req.headers;
    delete req.data;
    delete req.query_string;
    delete req.env;
    if (typeof req.url === "string") req.url = stripUrl(req.url);
    out.request = req;
  }

  if (Array.isArray(out.breadcrumbs)) {
    out.breadcrumbs = (out.breadcrumbs as Json[]).map((b) => scrubBreadcrumb(b));
  }

  // Everything else (message, exception text, stack frame vars, tags, extra, contexts).
  for (const key of Object.keys(out)) {
    if (key === "request" || key === "breadcrumbs") continue;
    out[key] = scrubValue(out[key], 0);
  }
  return out as T;
}

// Settings shared by the browser and the server. No replay, no user id, no tracing.
export function sentryOptions(dsn: string) {
  return {
    dsn,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: <T extends object>(event: T): T => scrubEvent(event),
    beforeBreadcrumb: <T extends object>(crumb: T): T => scrubBreadcrumb(crumb),
  };
}
