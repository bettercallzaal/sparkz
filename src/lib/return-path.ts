// Where to send someone after they sign in (?next=/c/<slug>#boost). Only a path on this
// site is allowed: it must start with one "/", with no scheme, host, backslash or control
// character, so a crafted link cannot bounce a signed-in person to another site.
// Pure and browser-safe: the sign-in routes and the Boost panel share it.

const MAX_LENGTH = 300;
const BASE = "https://return-path.invalid";

// The path to return to, or null when the value is missing or not a same-site path.
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (v.length === 0 || v.length > MAX_LENGTH) return null;
  if (!v.startsWith("/") || v.startsWith("//")) return null;
  // Backslashes and control characters (tab, newline) are read as slashes by browsers.
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c === 0x5c || c < 0x20 || c === 0x7f) return null;
  }
  try {
    const url = new URL(v, BASE);
    if (url.origin !== BASE) return null;
    const out = `${url.pathname}${url.search}${url.hash}`;
    // Dot segments collapse during normalisation ("/.//evil.com" becomes "//evil.com"), so
    // the output must be checked too: exactly one leading "/", no backslash, same origin.
    if (!out.startsWith("/") || out.startsWith("//") || out.includes("\\")) return null;
    if (new URL(out, BASE).origin !== BASE) return null;
    return out;
  } catch {
    return null;
  }
}
