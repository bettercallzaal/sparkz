"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { SignInButton } from "@farcaster/auth-kit";
import { useViewer, useViewerProfile } from "@/lib/view-as";
import JoinForm from "./JoinForm";
import OtherSignIn from "./OtherSignIn";
import TermsNote from "./TermsNote";
import { exchangeSiwf, fetchNonce, inMiniApp, miniAppSignIn } from "@/lib/auth-session-client";
import { safeReturnPath } from "@/lib/return-path";
import Flame from "./Flame";
import { useToast } from "./toast";
import { haptic } from "@/lib/native";
import { boostOutcome } from "@/lib/boost-state";

// Boost a Hearth. Signed in: one tap, as you (the server reads the session). Boosting
// needs sign-in (Zaal, ORD-465), so signed out, or when the server has no session for
// you, it asks you to sign in on the Me page.
export default function BoostForm({
  hearthId,
  initialBoosted = false,
  boostCount = 0,
}: {
  hearthId: string;
  // The server saw that this viewer's session already has a boost on this Hearth.
  initialBoosted?: boolean;
  boostCount?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const { isAuthenticated, profile } = useViewerProfile();
  const pathname = usePathname();
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [miniApp, setMiniApp] = useState(false);
  useEffect(() => {
    if (signInOpen) inMiniApp().then(setMiniApp);
  }, [signInOpen]);
  // Back to this Hearth's Boost box after signing in; same-site paths only.
  const returnTo = safeReturnPath(`${pathname}#boost`) ?? undefined;
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(initialBoosted ? "done" : "idle");
  // ORD-1710: on by default; the note below says what it does.
  const [showAsBacker, setShowAsBacker] = useState(true);

  const { ready, writesOpen, hasSession } = useViewer();
  // One tap for any signed-in backer: the server takes the identity from the session
  // cookie. On the session alone (app reopened, auth-kit empty) there is a FID but no
  // username yet (lib/session-profile.ts). A session with no FID (a wallet, or Apple,
  // Google, GitHub or email) boosts too.
  const oneTap = ((isAuthenticated && !!(profile?.username || profile?.fid)) || hasSession) && !needsSignIn;

  const boost = async () => {
    if (!oneTap) return;
    setState("busy");
    try {
      const body = {
        hearth_id: hearthId,
        show_as_backer: showAsBacker,
        ...(profile?.username ? { fc_username: profile.username } : {}),
      };
      const res = await fetch("/api/boost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      const outcome = boostOutcome(res.status, json);
      if (outcome.next === "done") {
        setState("done");
        void haptic("success");
        toast(outcome.message);
        router.refresh();
      } else if (outcome.next === "signin") {
        // Signed in on the client but no server session: ask them to sign in again.
        setNeedsSignIn(true);
        setState("idle");
      } else {
        setState("error");
        toast(outcome.message, "error");
      }
    } catch {
      setState("error");
      toast("Could not boost - try again.", "error");
    }
  };

  // Private alpha (lib/alpha-access.ts): /api/boost refuses anyone without a listed
  // session. Say so before they type, and let them join the waitlist right here.
  if (ready && !writesOpen) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p className="text-muted">
          Sparkz is in private testing, so Boost is closed for now. Join the waitlist and we
          will tell you when it opens.
        </p>
        <JoinForm interest="sparkz" />
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm">
        <Flame className="h-7 w-7 shrink-0 flame-pop" />
        <span>
          Boosted{boostCount > 0 ? ` (${boostCount})` : ""} - you are in the data now. Thanks for
          backing the work.
        </span>
      </div>
    );
  }

  if (oneTap) {
    return (
      <div className="flex flex-col gap-2">
        <button
          onClick={boost}
          disabled={state === "busy"}
          className="btn-spark min-h-11 rounded-md px-5 py-2 text-sm disabled:opacity-40"
        >
          {state === "busy" ? "Boosting..." : profile?.username ? `Boost as @${profile.username}` : "Boost"}
        </button>
        <label className="flex items-start gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={showAsBacker}
            onChange={(e) => setShowAsBacker(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Show me as a backer. Your public name and photo appear on this Hearth&apos;s Backers
            list. Never your wallet or email. Untick to stay &quot;a supporter&quot;; change it
            any time on Me.
          </span>
        </label>
        {state === "error" && <span className="text-xs text-red-400">try again</span>}
      </div>
    );
  }

  // Signed out: Boost opens the sign-in choices right here (ORD-1244). Farcaster first,
  // then whichever of Apple, Google, GitHub and email the server has on. Signing in comes
  // back to this Hearth, so one more tap boosts. Anyone can still look around signed out.
  const afterSignIn = () => window.location.reload();
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setSignInOpen((open) => !open)}
        aria-expanded={signInOpen}
        className="btn-spark min-h-11 rounded-md px-5 py-2 text-sm"
      >
        Boost
      </button>
      {!signInOpen && (
        <p className="text-xs text-muted">Sign in to boost this Hearth. Anyone can look around without signing in.</p>
      )}
      {signInOpen && (
        <div className="rounded-lg border border-border p-3">
          <p className="mb-3 text-sm font-medium">Sign in to boost this Hearth</p>
          {miniApp ? (
            <button
              type="button"
              onClick={async () => {
                setSignInError(null);
                try {
                  if (await miniAppSignIn()) afterSignIn();
                  else setSignInError("Sign-in could not be verified. Try again.");
                } catch {
                  setSignInError("Sign-in was cancelled.");
                }
              }}
              className="btn-spark min-h-11 rounded-lg px-5 py-2.5 text-sm font-semibold"
            >
              Sign in with Farcaster
            </button>
          ) : (
            <SignInButton
              nonce={fetchNonce}
              onSuccess={async (res) => {
                setSignInError(null);
                if (!res.message || !res.signature) return;
                const verified = await exchangeSiwf(res.message, res.signature);
                if (verified) afterSignIn();
                else setSignInError("Sign-in could not be verified. Try again.");
              }}
            />
          )}
          {signInError && <p className="mt-3 text-sm text-red-400">{signInError}</p>}
          <OtherSignIn mode="signin" next={returnTo} heading="No Farcaster account? Sign in another way." />
          <TermsNote action="signing in" />
        </div>
      )}
    </div>
  );
}
