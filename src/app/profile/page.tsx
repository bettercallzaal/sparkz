"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { SignInButton } from "@farcaster/auth-kit";
import { useViewer, useViewerProfile } from "@/lib/view-as";
import { ViewAsSwitcher } from "@/app/_components/ViewAs";
import { SetupZaoButton } from "@/app/_components/AdminSetup";
import Flame from "@/app/_components/Flame";
import YourSparks from "@/app/_components/YourSparks";
import HypersnapSigner from "@/app/_components/HypersnapSigner";
import DeleteAccount from "@/app/_components/DeleteAccount";
import BlockedList from "@/app/_components/BlockedList";
import TermsNote from "@/app/_components/TermsNote";
import ReviewCodeBox from "@/app/_components/ReviewCodeBox";
import OtherSignIn from "@/app/_components/OtherSignIn";
import { signInResultIsError, signInResultMessage } from "@/lib/sign-in-results";
import { REVIEW_ADDRESS } from "@/lib/review-address";
import pkg from "../../../package.json";
import {
  currentAccountId,
  currentAddress,
  currentFid,
  exchangeSiwf,
  fetchNonce,
  inMiniApp,
  miniAppSignIn,
  reviewSignInOn,
  signOut,
} from "@/lib/auth-session-client";

export default function ProfilePage() {
  const {
    isAuthenticated,
    profile: { fid, username, displayName, bio, pfpUrl, custody, verifications },
  } = useViewerProfile();

  // The verified server session (lib/session.ts). auth-kit's state above is
  // browser-only; owner actions on the server need this.
  const [realServerFid, setServerFid] = useState<number | null>(null);
  // Admin is decided by the server from the verified session (lib/auth.ts
  // isAdminSession, allowlist in lib/admin-identities.ts), read through useViewer.
  // It only decides what to show; every admin route checks again on the server.
  // View-as (lib/view-as.ts) can hide it and the session from the UI, never grant.
  const viewer = useViewer();
  const admin = viewer.admin;
  const serverFid = viewer.viewAs === "guest" ? null : realServerFid;
  const [miniApp, setMiniApp] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  // A wallet session with no FID: the SIWE admin door, or the App Review sign-in.
  const [realServerAddress, setServerAddress] = useState<string | null>(null);
  const serverAddress = viewer.viewAs === "guest" ? null : realServerAddress;
  // The App Review code box shows only while the server has SPARKZ_REVIEW_CODE set.
  const [reviewOn, setReviewOn] = useState(false);
  // A Sparkz account session (Apple, Google, GitHub or email; lib/accounts.ts).
  const [realServerAccountId, setServerAccountId] = useState<string | null>(null);
  const serverAccountId = viewer.viewAs === "guest" ? null : realServerAccountId;
  // ?signin=<code> from an Apple, Google or GitHub sign-in (lib/sign-in-results.ts).
  const signInResult = useSyncExternalStore(noSubscribe, readSignInParam, () => null);

  useEffect(() => {
    currentFid().then(setServerFid).catch(() => setServerFid(null));
    currentAddress().then(setServerAddress).catch(() => setServerAddress(null));
    currentAccountId().then(setServerAccountId).catch(() => setServerAccountId(null));
    inMiniApp().then(setMiniApp);
    reviewSignInOn().then(setReviewOn);
  }, []);

  // Zaal, 19 Nov 2026 (screenshot): reopened, this page showed "fid 19640" twice and no
  // picture. Only a fresh Farcaster sign-in fills auth-kit's profile; a reopened session
  // knows the FID alone. The header already fetches the public profile for that case
  // (HeaderAuth); this page now does the same.
  const lookupFid = fid ?? serverFid ?? null;
  const [looked, setLooked] = useState<PublicProfile | null>(null);
  useEffect(() => {
    if (!lookupFid || (displayName && pfpUrl)) return;
    let alive = true;
    fetch(`/api/hypersnap/profile?fid=${lookupFid}`)
      .then((r) => r.json())
      .then((j) => {
        if (alive && j?.ok && j.data) setLooked(j.data as PublicProfile);
      })
      .catch(() => {
        // The FID still shows; a missing name is not worth an error banner.
      });
    return () => {
      alive = false;
    };
  }, [lookupFid, displayName, pfpUrl]);
  const shownName = displayName ?? looked?.display ?? username ?? looked?.username ?? null;
  const shownUsername = username ?? looked?.username ?? null;
  const shownPfp = pfpUrl ?? looked?.pfp ?? null;
  const shownBio = bio ?? looked?.bio ?? null;

  async function onMiniAppSignIn() {
    setSignInError(null);
    try {
      const verified = await miniAppSignIn();
      if (verified) setServerFid(verified);
      else setSignInError("Sign-in could not be verified. Try again.");
    } catch {
      setSignInError("Sign-in was cancelled.");
    }
  }

  // Signed in through the mini-app door: no auth-kit profile, but a verified FID.
  const miniAppSession = !isAuthenticated && serverFid !== null;
  // Signed in with a wallet only (no Farcaster identity).
  const walletSession = !isAuthenticated && serverFid === null && serverAddress !== null;
  // Signed in with Apple, Google, GitHub or email, with no FID or wallet linked.
  const accountSession =
    !isAuthenticated && serverFid === null && serverAddress === null && serverAccountId !== null;
  const signedIn = isAuthenticated || serverFid !== null || walletSession || accountSession;
  const resultMessage = signInResultMessage(signInResult);

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="text-sm text-muted hover:text-foreground">
          &larr; Sparkz
        </Link>

      </div>

      <header className="mb-8 flex items-center gap-3">
        <Flame className="h-8 w-8" />
        <div>
          {/* Design brief G1: this page is "Me" in the tab bar, so it says Me once you
              are signed in, and plainly asks you to sign in when you are not. */}
          <h1 className="text-2xl font-semibold tracking-tight">
            {signedIn ? "Me" : "Sign in"}
          </h1>
          <p className="text-sm text-muted">
            {signedIn
              ? "Your Hearths and your Farcaster identity."
              : "Sign in to boost Hearths and see your Sparkz."}
          </p>
        </div>
      </header>

      {resultMessage && (
        <p
          role="status"
          className={`mb-6 text-sm ${signInResultIsError(signInResult) ? "text-red-400" : "text-muted"}`}
        >
          {resultMessage}
        </p>
      )}

      {miniAppSession ? (
        <section className="glass p-5">
          <ProfileHeader
            name={shownName}
            username={shownUsername}
            pfp={shownPfp}
            fid={serverFid}
          />
          {shownBio && <p className="mt-4 text-sm text-muted">{shownBio}</p>}
        </section>
      ) : walletSession ? (
        <section className="glass p-5">
          <div className="text-lg font-semibold">
            {serverAddress?.toLowerCase() === REVIEW_ADDRESS ? "App Review account" : "Wallet"}
          </div>
          <div className="mt-1 font-mono text-xs text-muted">
            {serverAddress?.slice(0, 6)}...{serverAddress?.slice(-4)}
          </div>
          <p className="mt-4 text-sm text-muted">
            You can browse and boost Hearths. Opening a Hearth needs a Farcaster account.
          </p>
        </section>
      ) : accountSession ? (
        <section className="glass p-5">
          <div className="text-lg font-semibold">Signed in</div>
          <p className="mt-4 text-sm text-muted">
            You can browse, boost, report and block. Opening a Hearth needs a Farcaster account.
          </p>
        </section>
      ) : !isAuthenticated ? (
        <section className="glass p-5">
          <p className="mb-4 text-sm text-muted">
            Connect your Farcaster account. Free, protocol-native - no wallet gas,
            no email. This is the identity your Hearths and casts hang off of.
          </p>
          {miniApp ? (
            <button
              type="button"
              onClick={onMiniAppSignIn}
              className="btn-spark rounded-lg px-5 py-2.5 text-sm font-semibold"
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
                setServerFid(verified);
                if (!verified) setSignInError("Sign-in could not be verified. Try again.");
              }}
            />
          )}
          {signInError && <p className="mt-3 text-sm text-red-400">{signInError}</p>}
          <OtherSignIn mode="signin" />
          <TermsNote action="signing in" />
          {reviewOn && (
            <ReviewCodeBox
              onSignedIn={() => {
                currentAddress().then(setServerAddress).catch(() => setServerAddress(null));
              }}
            />
          )}
        </section>
      ) : (
        <section className="glass p-5">
          <ProfileHeader
            name={shownName}
            username={shownUsername}
            pfp={shownPfp}
            fid={fid ?? null}
          />

          {shownBio && <p className="mt-4 text-sm text-muted">{shownBio}</p>}

          <div className="mt-4 space-y-1 text-xs text-muted">
            {custody && (
              <p>
                custody wallet{" "}
                <span className="font-mono text-foreground">
                  {custody.slice(0, 6)}...{custody.slice(-4)}
                </span>
              </p>
            )}
            {verifications && verifications.length > 0 && (
              <p>
                verified wallet{" "}
                <span className="font-mono text-foreground">
                  {verifications[0].slice(0, 6)}...{verifications[0].slice(-4)}
                </span>
                {verifications.length > 1 ? ` +${verifications.length - 1}` : ""}
              </p>
            )}
          </div>

          {serverFid === null && (
            <p className="mt-4 text-xs text-muted">
              {signInError ?? "Verifying your sign-in with the server..."}
            </p>
          )}
        </section>
      )}

      {signedIn && (fid || serverFid) && <YourSparks fid={fid ?? serverFid!} />}
      {signedIn && (
        <section className="glass mt-4 p-3">
          <Link href="/my-hearths" className="flex min-h-11 items-center justify-between text-sm">
            <span className="font-medium">Your Hearths</span>
            <span className="text-muted">Manage and explore your Hearths <span aria-hidden>&rsaquo;</span></span>
          </Link>
        </section>
      )}
      {fid ? <HypersnapSigner fid={fid} custody={custody ?? null} /> : null}

      {signedIn && (
        <>
          <SettingsSection title="Account" compact>
            <SettingsRow
              label="Farcaster"
              value={
                shownUsername
                  ? `@${shownUsername}`
                  : (fid ?? serverFid)
                    ? `fid ${fid ?? serverFid}`
                    : "Not linked"
              }
            />
            {walletSession ? (
              <SettingsRow label="Signed-in wallet" value={shortAddr(serverAddress) ?? "None linked"} />
            ) : custody ? (
              <SettingsRow label="Custody wallet" value={shortAddr(custody) ?? "None linked"} />
            ) : null}
            {verifications?.map((address) => (
              <SettingsRow key={address} label="Linked wallet" value={shortAddr(address) ?? "None linked"} />
            ))}
            <OtherSignIn mode="link" />
            <div className="px-3 pb-2">
              <SignOutLink
                onDone={() => {
                  setServerAddress(null);
                  setServerFid(null);
                  setServerAccountId(null);
                }}
              />
            </div>
          </SettingsSection>

          <SettingsSection title="Privacy and data">
            <div className="px-3">
              <BlockedList />
            </div>
            <SettingsLink href="/support" label="How reporting and blocking work" />
            <div className="px-3 pb-2">
              <DeleteAccount />
            </div>
          </SettingsSection>
        </>
      )}

      {(admin || viewer.realAdmin) && (
        <details className="glass mt-6 rounded-lg p-2">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-accent">Admin</summary>
          {admin && (
            <>
              <ul>
                {ADMIN_LINKS.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm active:bg-white/10">
                      {l.label}<span aria-hidden className="text-muted">&rsaquo;</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <details className="mt-1 rounded-md px-3 pb-2 text-sm">
                <summary className="flex min-h-11 cursor-pointer items-center text-muted">One-time setup</summary>
                <div className="-mx-3"><SetupZaoButton /></div>
              </details>
            </>
          )}
          <ViewAsSwitcher />
        </details>
      )}

      <details className="glass mt-6 rounded-lg p-2">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-muted">Support and legal</summary>
        <SettingsLink href="/support" label="Support" />
        <SettingsLink href="/privacy" label="Privacy Policy" />
        <SettingsLink href="/terms" label="Terms of Use" />
      </details>

      {/* About Sparkz: in the iPhone app the header menu and footer are hidden, so the
          marketing pages live here under Me as one list (design brief A2; App Store
          guideline 4.2.2: an app should not be mainly marketing pages and links).
          On the website the header and footer already carry these, so it stays hidden. */}
      <details className="glass mt-6 rounded-lg p-2">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-muted">About Sparkz</summary>
        <SettingsRow label="Version" value={appVersionLabel()} />
        <ul className="hidden [html[data-shell=ios]_&]:block">
          {ABOUT.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm active:bg-white/10"
              >
                {l.label}
                <span aria-hidden className="text-muted">&rsaquo;</span>
              </a>
            </li>
          ))}
          <li>
            <a
              href="https://github.com/bettercallzaal/sparkz/blob/main/NOTICE"
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm active:bg-white/10"
            >
              Open-source notices
              <span aria-hidden className="text-muted">&rsaquo;</span>
            </a>
          </li>
        </ul>
        {/* Required by the Reown and WalletConnect Community Licenses (see NOTICE). The
            web footer carries the same line; the footer is hidden in the iPhone app. */}
        <p className="px-3 pt-1 pb-2 text-xs text-muted">
          Wallet connection: Portions © 2025 Reown, Inc. All Rights Reserved.
        </p>
      </details>
    </main>
  );
}

// Shown only to an admin session. The pages call admin-only API routes, which run
// requireAdmin on the server.
const ADMIN_LINKS = [
  { href: "/admin", label: "Admin dashboard" },
  { href: "/admin/pending", label: "Pending approvals" },
  { href: "/admin/team", label: "Team applications" },
  { href: "/admin/new", label: "New Hearth (operator)" },
  { href: "/admin/add-repo", label: "Add a repo Hearth" },
  { href: "/admin/empire", label: "Empire tools" },
];

const ABOUT = [
  { href: "/demo", label: "How it works" },
  { href: "/manifesto", label: "Manifesto" },
  { href: "/blog", label: "Blog" },
];

type PublicProfile = {
  username?: string;
  display?: string;
  pfp?: string;
  bio?: string;
};

// Name, @handle and picture, with the FID as the small line. Falls back to "fid N" as
// the name only when the public profile could not be read.
function ProfileHeader({
  name,
  username,
  pfp,
  fid,
}: {
  name: string | null;
  username: string | null;
  pfp: string | null;
  fid: number | null;
}) {
  return (
    <div className="flex items-center gap-4">
      {pfp && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pfp} alt="" className="h-16 w-16 shrink-0 rounded-full object-cover ring-2 ring-accent" />
      )}
      <div className="min-w-0">
        <div className="text-lg font-semibold">{name ?? (fid ? `fid ${fid}` : "Signed in")}</div>
        {username && <div className="text-sm text-accent">@{username}</div>}
        {name && fid ? <div className="text-xs text-muted">fid {fid}</div> : null}
      </div>
    </div>
  );
}

// Ends the server session. auth-kit keeps its own browser state, so reload to
// clear both.
function SignOutLink({ onDone }: { onDone: () => void }) {
  return (
    <button
      type="button"
      onClick={async () => {
        await signOut();
        onDone();
        window.location.reload();
      }}
      className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm text-muted hover:text-foreground active:bg-white/10"
    >
      Sign out
    </button>
  );
}

// The web app's version and, on a Vercel build, the commit it was built from. The iOS
// shell's own build number is not readable from the page without the @capacitor/app
// plugin, which build 6 does not carry.
function appVersionLabel(): string {
  const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;
  return sha ? `${pkg.version} (${sha.slice(0, 7)})` : pkg.version;
}

// The URL does not change under this page, so there is nothing to subscribe to.
function noSubscribe(): () => void {
  return () => {};
}

function readSignInParam(): string | null {
  return new URLSearchParams(window.location.search).get("signin");
}

function shortAddr(a: string | null | undefined): string | null {
  return a ? `${a.slice(0, 6)}...${a.slice(-4)}` : null;
}

// Settings sections on Me (Zaal, 25 Nov 2026: "add way more to the profile for settings
// etc"). Only things that exist: no notification settings (none exist yet), nothing that
// moves money or connects a wallet.
function SettingsSection({ title, children, compact = false }: { title: string; children: React.ReactNode; compact?: boolean }) {
  return (
    <section className={`glass ${compact ? "mt-4 p-1" : "mt-6 p-2"}`}>
      <h2 className={`px-3 ${compact ? "pt-1 pb-0.5" : "pt-2 pb-1"} text-xs font-medium uppercase tracking-wide text-muted`}>{title}</h2>
      {children}
    </section>
  );
}

function SettingsRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-3 text-sm">
      <span>{label}</span>
      <span className="truncate font-mono text-xs text-muted">{value}</span>
    </div>
  );
}

function SettingsLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm active:bg-white/10"
    >
      {label}
      <span aria-hidden className="text-muted">&rsaquo;</span>
    </Link>
  );
}
