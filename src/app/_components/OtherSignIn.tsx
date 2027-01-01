"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { isShell } from "@/app/_components/NativeShell";
import {
  isNativeAndroid,
  nativeAppleAvailable,
  nativeAppleSignIn,
  nativeGoogleAvailable,
  nativeGoogleSignIn,
} from "@/lib/native";
import {
  emailCodeStart,
  emailCodeVerify,
  googleWebStart,
  signInOptions,
  type OtherProvider,
  type SignInOptions,
} from "@/lib/auth-session-client";

// Sign in without crypto (ORD-1045 item 1): Apple, Google, GitHub and an emailed code,
// next to the Farcaster sign-in on the Me page. Each button shows only when the server has
// that provider's keys (GET /api/auth/providers), so with none set this draws nothing.
//
// mode "signin": for a signed-out visitor. mode "link": for a signed-in person, listing the
// ways they can sign in and offering the rest.
//
// In the iPhone app the web OAuth buttons stay hidden. Apple and Google show there as native
// buttons (their own sheets) once the app build carries the plugin; GitHub follows in a later build. Android keeps Apple and GitHub in its WebView so the callback
// sets the app's session cookie. Google refuses sign-in inside a WebView.

const NAMES: Record<string, string> = {
  apple: "Apple",
  google: "Google",
  github: "GitHub",
  email: "Email",
  farcaster: "Farcaster",
  wallet: "Wallet",
};

const OAUTH: readonly Exclude<OtherProvider, "email">[] = ["apple", "google", "github"];

interface OtherSignInProps {
  mode: "signin" | "link";
  /** Called after an email code signs the person in (the OAuth buttons reload the page). */
  onSignedIn?: () => void;
  /** A same-site path to land on after an Apple, Google or GitHub sign-in (lib/return-path.ts). */
  next?: string;
  /** Replaces the "No Farcaster account?" line in signin mode. */
  heading?: string;
}

export default function OtherSignIn({ mode, onSignedIn, next, heading }: OtherSignInProps) {
  const [options, setOptions] = useState<SignInOptions | null>(null);
  const inShell = useSyncExternalStore(noSubscribe, isShell, () => false);
  const android = useSyncExternalStore(noSubscribe, isNativeAndroid, () => false);
  const nativeApple = useSyncExternalStore(noSubscribe, nativeAppleAvailable, () => false);
  const nativeGoogle = useSyncExternalStore(noSubscribe, nativeGoogleAvailable, () => false);

  const framed = useSyncExternalStore(noSubscribe, isFramed, () => false);

  useEffect(() => {
    signInOptions().then(setOptions);
  }, []);

  if (!options) return null;
  const linkedProviders = new Set(options.linked.map((l) => l.provider));
  const oauth = inShell && !android
    ? []
    : android
      ? OAUTH.filter((p) => p !== "google" && options.providers[p] && !(mode === "link" && linkedProviders.has(p)))
    : OAUTH.filter((p) => options.providers[p] && !(mode === "link" && linkedProviders.has(p)));
  const email = options.providers.email && !(mode === "link" && linkedProviders.has("email"));
  const appleInApp = inShell && !android && nativeApple && !(mode === "link" && linkedProviders.has("apple"));
  const googleInApp = inShell && !android && nativeGoogle && options.googleNative === true && !(mode === "link" && linkedProviders.has("google"));
  // Google refuses to open inside a frame (a mini app), so the button is for a normal tab.
  const googleWeb = !inShell && !framed && !(mode === "link" && linkedProviders.has("google")) ? options.googleWeb : undefined;
  const anything = appleInApp || googleInApp || googleWeb || oauth.length > 0 || email || (mode === "link" && options.linked.length > 0);
  if (!anything) return null;

  const suffix = mode === "link" ? "?link=1" : next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <div className={mode === "signin" ? "mt-5 border-t border-border pt-4" : "px-3 pb-2"}>
      {mode === "signin" ? (
        <p className="text-sm font-medium">{heading ?? "No Farcaster account? Sign in another way."}</p>
      ) : (
        <>
          <p className="pt-2 text-sm">Ways you sign in</p>
          {options.linked.length > 0 && (
            <ul className="mt-1 space-y-1">
              {options.linked.map((l) => (
                <li key={`${l.provider}:${l.label ?? ""}`} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                  <span>{NAMES[l.provider] ?? l.provider}</span>
                  {l.label && <span className="truncate font-mono text-xs text-muted">{l.label}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {appleInApp && <NativeAppleButton link={mode === "link"} onDone={onSignedIn} />}
      {googleInApp && <NativeAppleButton provider="google" link={mode === "link"} onDone={onSignedIn} />}

      {googleWeb && <GoogleWebButton clientId={googleWeb} link={mode === "link"} next={next} />}

      {oauth.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {oauth.map((p) => (
            <a
              key={p}
              href={`/api/auth/oauth/${p}${suffix}`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 text-sm hover:text-foreground active:bg-white/10"
            >
              {mode === "link" ? `Add ${NAMES[p]}` : `Continue with ${NAMES[p]}`}
            </a>
          ))}
        </div>
      )}

      {email && <EmailCodeForm link={mode === "link"} onDone={onSignedIn} />}
    </div>
  );
}

// Whether this is the iPhone app does not change while the page is open.
function noSubscribe(): () => void {
  return () => {};
}

function isFramed(): boolean {
  return window.self !== window.top;
}

// Google on the website without a client secret (lib/google-web.ts): leaves for Google's
// account picker and comes back through /auth/google.
function GoogleWebButton({ clientId, link, next }: { clientId: string; link: boolean; next?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await googleWebStart(clientId, link, next).catch(() => "Could not start Google sign-in. Try again.");
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm hover:text-foreground active:bg-white/10 disabled:opacity-50"
      >
        {busy ? "Opening Google..." : link ? "Add Google" : "Continue with Google"}
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}

// Sign in with Apple in the iPhone app: Apple's own sheet, then a fresh load so every part
// of the page reads the new session. Closing the sheet is not an error.
function NativeAppleButton({ link, onDone, provider = "apple" }: { link: boolean; onDone?: () => void; provider?: "apple" | "google" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await (provider === "google" ? nativeGoogleSignIn(link) : nativeAppleSignIn(link));
    setBusy(false);
    if (result.ok) {
      onDone?.();
      window.location.reload();
      return;
    }
    if (!result.cancelled) setError(result.error);
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-white px-4 text-sm font-medium text-black disabled:opacity-50"
      >
        {busy ? "Signing in..." : link ? `Add ${NAMES[provider]}` : `Continue with ${NAMES[provider]}`}
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}

function EmailCodeForm({ link, onDone }: { link: boolean; onDone?: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(null);
    const result = await emailCodeStart(email.trim()).catch(() => ({
      error: "Could not send the code. Try again.",
      enterCode: false,
    }));
    setBusy(false);
    setError(result.error);
    if (result.enterCode) setSent(true);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    const err = await emailCodeVerify(email.trim(), code.trim(), link).catch(() => "Sign-in failed. Try again.");
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    setDone(true);
    onDone?.();
    // A fresh load, so every part of the page reads the new session.
    window.location.reload();
  }

  if (done) return <p className="mt-3 text-sm text-muted">{link ? "Email added." : "Signed in."}</p>;

  return sent ? (
    <form onSubmit={verify} className="mt-3">
      <label htmlFor="email-code" className="text-sm">
        Enter the six-digit code we sent to {email.trim()}
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="email-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 text-sm tracking-widest"
        />
        <button
          type="submit"
          disabled={busy || code.length !== 6}
          className="btn-spark min-h-11 rounded-lg px-4 text-sm disabled:opacity-50"
        >
          {busy ? "Checking..." : link ? "Add email" : "Sign in"}
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          setSent(false);
          setCode("");
          setError(null);
        }}
        className="mt-2 min-h-11 text-xs text-muted hover:text-foreground"
      >
        Use a different email
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </form>
  ) : (
    <form onSubmit={send} className="mt-3">
      <label htmlFor="sign-in-email" className="text-sm">
        {link ? "Add an email" : "Email"}
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="sign-in-email"
          type="email"
          autoComplete="email"
          autoCapitalize="off"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 text-sm"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="min-h-11 rounded-lg border border-border px-4 text-sm disabled:opacity-50"
        >
          {busy ? "Sending..." : "Email me a code"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </form>
  );
}
