"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SignInButton, useSignIn, type StatusAPIResponse } from "@farcaster/auth-kit";
import { fetchNonce } from "@/lib/auth-session-client";
import { farcasterAppHref, isAndroidBrowser, isPhoneBrowser } from "@/lib/farcaster-app-link";
import { isNativeAndroid } from "@/lib/native";

type OnSignedIn = (res: StatusAPIResponse) => void;

// Sign in with Farcaster on the Me page. On a computer it stays folded under the wallet
// (Zaal, 10 Dec 2026: wallet first, Farcaster optional) and shows a QR code. On a phone it
// is a button in plain sight that opens the Farcaster app: folded away, people with the app
// tapped "Connect wallet" and only saw other wallets (Collin, 22 Dec 2026).
export default function FarcasterSignIn({ onSignedIn }: { onSignedIn: OnSignedIn }) {
  const phone = useSyncExternalStore(noSubscribe, () => isPhoneBrowser(navigator.userAgent), () => false);
  if (phone) return <OpenFarcasterApp onSignedIn={onSignedIn} />;
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-muted">Or sign in with Farcaster</summary>
      <div className="mt-3">
        <SignInButton nonce={fetchNonce} onSuccess={onSignedIn} />
      </div>
    </details>
  );
}

function OpenFarcasterApp({ onSignedIn }: { onSignedIn: OnSignedIn }) {
  const { connect, reconnect, signIn, isError, isSuccess, channelToken, url } = useSignIn({
    nonce: fetchNonce,
    onSuccess: onSignedIn,
  });
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (!channelToken) void connect();
  }, [channelToken, connect]);

  // While the Farcaster app is in front, the browser can cut off the check that waits for
  // the approval. Coming back starts it again on the same request.
  const failed = useRef(false);
  useEffect(() => {
    failed.current = isError;
  }, [isError]);
  useEffect(() => {
    if (!opened || isSuccess) return;
    const onBack = () => {
      if (document.visibilityState === "visible" && failed.current) signIn();
    };
    document.addEventListener("visibilitychange", onBack);
    return () => document.removeEventListener("visibilitychange", onBack);
  }, [opened, isSuccess, signIn]);

  // The Android app's own WebView gets the plain link: intent: is for real browsers.
  const android = isAndroidBrowser(navigator.userAgent) && !isNativeAndroid();
  const href = farcasterAppHref(url, android);
  const look =
    "inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-medium active:bg-white/10";

  return (
    <div className="mt-3">
      {href ? (
        <a
          href={href}
          // intent: must stay in this tab; the plain link opens beside it so this page keeps waiting.
          {...(android ? {} : { target: "_blank", rel: "noopener noreferrer" })}
          onClick={() => {
            setOpened(true);
            signIn();
          }}
          className={look}
        >
          Sign in with Farcaster
        </a>
      ) : (
        <button type="button" disabled={!isError} onClick={() => reconnect()} className={`${look} disabled:opacity-60`}>
          {isError ? "Farcaster did not answer. Try again" : "Sign in with Farcaster"}
        </button>
      )}
      {opened && !isSuccess && (
        <p role="status" className="mt-2 text-xs text-muted">
          Approve it in the Farcaster app, then come back here.
        </p>
      )}
    </div>
  );
}

// The browser does not change while the page is open.
function noSubscribe(): () => void {
  return () => {};
}
