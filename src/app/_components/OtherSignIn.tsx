"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { AppleSignIn } from "@capawesome/capacitor-apple-sign-in";
import { isShell } from "@/app/_components/NativeShell";
import {
  emailCodeStart,
  emailCodeVerify,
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
// Native Apple uses AuthenticationServices; GitHub runs the same web OAuth callback in an
// in-app browser session and returns through the app's sparkz:// URL handler.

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
}

export default function OtherSignIn({ mode, onSignedIn }: OtherSignInProps) {
  const [options, setOptions] = useState<SignInOptions | null>(null);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [nativeBusy, setNativeBusy] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const inShell = useSyncExternalStore(noSubscribe, isShell, () => false);

  useEffect(() => {
    signInOptions().then(setOptions);
  }, []);

  useEffect(() => {
    setNativeAvailable(Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios");
    const listener = App.addListener("appUrlOpen", async ({ url }) => {
      let callback: URL;
      try {
        callback = new URL(url);
      } catch {
        return;
      }
      if (callback.protocol !== "sparkz:" || callback.hostname !== "auth" || callback.pathname !== "/callback") return;
      const handoff = callback.searchParams.get("handoff");
      if (!handoff) {
        setNativeError("GitHub sign-in did not finish. Try again.");
        return;
      }
      const response = await fetch("/api/auth/native/session", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handoff }),
      }).catch(() => null);
      if (!response?.ok) {
        setNativeError("Could not finish GitHub sign-in. Try again.");
        return;
      }
      window.location.reload();
    });
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, []);

  if (!options) return null;
  const linkedProviders = new Set(options.linked.map((l) => l.provider));
  const oauth = inShell
    ? []
    : OAUTH.filter((p) => options.providers[p] && !(mode === "link" && linkedProviders.has(p)));
  const nativeOauth = nativeAvailable
    ? (["apple", "github"] as const).filter((p) => options.providers[p] && !(mode === "link" && linkedProviders.has(p)))
    : [];
  const email = options.providers.email && !(mode === "link" && linkedProviders.has("email"));
  const anything = oauth.length > 0 || nativeOauth.length > 0 || email || (mode === "link" && options.linked.length > 0);
  if (!anything) return null;

  const suffix = mode === "link" ? "?link=1" : "";

  return (
    <div className={mode === "signin" ? "mt-5 border-t border-border pt-4" : "px-3 pb-2"}>
      {mode === "signin" ? (
        <p className="text-sm font-medium">No Farcaster account? Sign in another way.</p>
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

      {nativeOauth.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {nativeOauth.map((provider) => (
            <button
              key={provider}
              type="button"
              disabled={nativeBusy}
              onClick={() => {
                setNativeError(null);
                setNativeBusy(true);
                const action = provider === "apple" ? nativeAppleSignIn : nativeGitHubSignIn;
                void action(mode === "link").then((error) => {
                  setNativeBusy(false);
                  if (error) setNativeError(error);
                });
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 text-sm hover:text-foreground active:bg-white/10 disabled:opacity-50"
            >
              {nativeBusy ? "Connecting..." : `${mode === "link" ? "Add" : "Continue with"} ${NAMES[provider]}`}
            </button>
          ))}
        </div>
      )}
      {nativeError && <p role="alert" className="mt-2 text-sm text-red-400">{nativeError}</p>}

      {email && <EmailCodeForm link={mode === "link"} onDone={onSignedIn} />}
    </div>
  );
}

async function nativeAppleSignIn(link: boolean): Promise<string | null> {
  try {
    const challengeResponse = await fetch("/api/auth/apple/native", { credentials: "include" });
    const challenge = await challengeResponse.json().catch(() => null);
    if (!challengeResponse.ok || typeof challenge?.nonce !== "string") return "Apple sign-in is currently unavailable.";
    const result = await AppleSignIn.signIn({ scopes: [], nonce: challenge.nonce });
    const response = await fetch("/api/auth/apple/native", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identityToken: result.idToken, nonce: challenge.nonce, link }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.ok) return body?.error === "Sign in before linking Apple" ? body.error : "Apple sign-in could not be completed.";
    window.location.reload();
    return null;
  } catch {
    return "Apple sign-in was cancelled or could not be completed.";
  }
}

async function nativeGitHubSignIn(link: boolean): Promise<string | null> {
  try {
    const query = new URLSearchParams({ native: "1" });
    if (link) query.set("link", "1");
    await Browser.open({ url: `${window.location.origin}/api/auth/oauth/github?${query.toString()}` });
    return null;
  } catch {
    return "GitHub sign-in could not be opened.";
  }
}

// Whether this is the iPhone app does not change while the page is open.
function noSubscribe(): () => void {
  return () => {};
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
    const err = await emailCodeStart(email.trim()).catch(() => "Could not send the code. Try again.");
    setBusy(false);
    if (err) setError(err);
    else setSent(true);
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
