"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { refreshMe, useViewer, useViewerProfile } from "@/lib/view-as";
import { ViewAsSwitcher } from "@/app/_components/ViewAs";
import YourSparks from "@/app/_components/YourSparks";
import HypersnapSigner from "@/app/_components/HypersnapSigner";
import DeleteAccount from "@/app/_components/DeleteAccount";
import SongLog from "@/app/_components/SongLog";
import BlockedList from "@/app/_components/BlockedList";
import FollowLists from "@/app/_components/FollowLists";
import TermsNote from "@/app/_components/TermsNote";
import ReviewCodeBox from "@/app/_components/ReviewCodeBox";
import OtherSignIn from "@/app/_components/OtherSignIn";
import FarcasterSignIn from "@/app/_components/FarcasterSignIn";
import WalletSignIn from "@/app/_components/WalletSignIn";
import WalletPanel, { WalletPill, type KnownWallet, type WalletRead } from "@/app/_components/WalletPanel";
import { useAccountWallets } from "@/app/_components/useAccountWallets";
import WalletProviders from "@/app/admin/empire/providers";
import SettingsTabs, { type SettingsPane } from "@/app/_components/SettingsTabs";
import SettingsHero from "@/app/_components/SettingsHero";
import { signInResultIsError, signInResultMessage } from "@/lib/sign-in-results";
import { REVIEW_ADDRESS } from "@/lib/review-address";
import pkg from "../../../package.json";
import {
  currentAddress,
  exchangeSiwf,
  inMiniApp,
  miniAppSignIn,
  reviewSignInOn,
  signOut,
} from "@/lib/auth-session-client";

/** Who the server says is signed in, read with the page (profile/page.tsx). */
export type FirstSession = { fid: number | null; address: string | null; accountId: string | null };

export default function ProfileScreen({ first }: { first: FirstSession }) {
  const {
    isAuthenticated,
    profile: { fid, username, displayName, bio, pfpUrl, custody, verifications },
  } = useViewerProfile();

  // The verified server session (lib/session.ts). auth-kit's state above is
  // browser-only; owner actions on the server need this.
  const [realServerFid, setServerFid] = useState<number | null>(first.fid);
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
  const [realServerAddress, setServerAddress] = useState<string | null>(first.address);
  const serverAddress = viewer.viewAs === "guest" ? null : realServerAddress;
  // The App Review code box shows only while the server has SPARKZ_REVIEW_CODE set.
  const [reviewOn, setReviewOn] = useState(false);
  // A Sparkz account session (Apple, Google, GitHub or email; lib/accounts.ts).
  const [realServerAccountId, setServerAccountId] = useState<string | null>(first.accountId);
  const serverAccountId = viewer.viewAs === "guest" ? null : realServerAccountId;
  // ?signin=<code> from an Apple, Google or GitHub sign-in (lib/sign-in-results.ts).
  const signInResult = useSyncExternalStore(noSubscribe, readSignInParam, () => null);

  useEffect(() => {
    inMiniApp().then(setMiniApp);
    reviewSignInOn().then(setReviewOn);
  }, []);

  // Zaal, 19 Nov 2026 (screenshot): reopened, this page showed "fid 19640" twice and no
  // picture. Only a fresh Farcaster sign-in fills auth-kit's profile; a reopened session
  // knows the FID alone. The header already fetches the public profile for that case
  // (HeaderAuth); this page now does the same.
  const lookupFid = fid ?? serverFid ?? null;
  const [looked, setLooked] = useState<PublicProfile | null>(null);
  const [lookup, setLookup] = useState<WalletRead>("reading");
  useEffect(() => {
    if (!lookupFid) return;
    let alive = true;
    fetch(`/api/hypersnap/profile?fid=${lookupFid}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        // A node that is down answers with no profile, which is "could not check", not "none".
        if (j?.ok && j.data) setLooked(j.data as PublicProfile);
        setLookup(j?.ok && j.data ? "done" : "failed");
      })
      .catch(() => alive && setLookup("failed"));
    return () => {
      alive = false;
    };
  }, [lookupFid]);
  const shownName = displayName ?? looked?.display ?? username ?? looked?.username ?? null;
  const shownUsername = username ?? looked?.username ?? null;
  const shownPfp = pfpUrl ?? looked?.pfp ?? null;
  const shownBio = bio ?? looked?.bio ?? null;

  async function onMiniAppSignIn() {
    setSignInError(null);
    try {
      const verified = await miniAppSignIn();
      if (verified) {
        setServerFid(verified);
        void refreshMe();
      }
      else setSignInError("Sign-in could not be verified. Try again.");
    } catch {
      setSignInError("Sign-in was cancelled.");
    }
  }

  // Signed in with a wallet only (no Farcaster identity).
  const walletSession = !isAuthenticated && serverFid === null && serverAddress !== null;
  // Signed in with Apple, Google, GitHub or email, with no FID or wallet linked.
  const accountSession =
    !isAuthenticated && serverFid === null && serverAddress === null && serverAccountId !== null;
  const signedIn = isAuthenticated || serverFid !== null || walletSession || accountSession;
  const resultMessage = signInResultMessage(signInResult);

  const isReview = serverAddress?.toLowerCase() === REVIEW_ADDRESS;
  const myFid = fid ?? serverFid;
  // Only a server session can hold wallets, and the App Review one is shared.
  const canAddWallets = !isReview && (serverFid !== null || serverAddress !== null || serverAccountId !== null);
  const { wallets: added, setWallets: setAdded } = useAccountWallets(canAddWallets);

  // Every wallet that is on this account, and where it came from. The Farcaster ones used to
  // come only from a fresh sign-in, so a reopened page showed no wallet at all and nobody
  // could tell if theirs was connected; the public profile fills that gap.
  const wallets = knownWallets([
    [walletSession && !isReview ? serverAddress : null, "You signed in with this one"],
    ...added.map((a): [string, string] => [a, "Added by you"]),
    [custody, "Holds your Farcaster account"],
    ...(verifications ?? []).map((v): [string, string] => [v, "Verified on your Farcaster account"]),
    [looked?.address, "Main wallet on your Farcaster profile"],
  ]);

  // Only a Farcaster account has wallets to look up; the others are known from the sign-in.
  const walletRead: WalletRead = myFid ? lookup : "done";

  async function onFarcaster(res: { message?: string; signature?: string }) {
    setSignInError(null);
    if (!res.message || !res.signature) return;
    const verified = await exchangeSiwf(res.message, res.signature);
    setServerFid(verified);
    if (verified) void refreshMe();
    else setSignInError("Sign-in could not be verified. Try again.");
  }

  if (!signedIn) {
    return (
      <main className="set mx-auto w-full max-w-xl flex-1 px-4 pb-16">
        <SettingsHero picture="/brand/sparkz-logo.png" name="Sign in" line="Boost Hearths, follow friends and see your Sparkz." />
        {resultMessage && (
          <p role="status" className={`mb-6 ${signInResultIsError(signInResult) ? "text-red-400" : "text-muted"}`}>{resultMessage}</p>
        )}
        <section>
          {miniApp ? (
            // Inside a Farcaster client the account is already there: one tap.
            <>
              <p className="mb-4 text-muted">Sign in with the Farcaster account you are using.</p>
              <button type="button" onClick={onMiniAppSignIn} className="btn-spark set-main">
                Sign in with Farcaster
              </button>
            </>
          ) : (
            // On the web: wallet first, then Apple, Google or GitHub for people without a
            // wallet, and Farcaster as an optional extra (Zaal, 10 Dec 2026).
            <>
              <p className="mb-4 text-muted">Sign in with your wallet. No wallet? Pick another way below.</p>
              <WalletSignIn
                onSignedIn={() => {
                  void refreshMe();
                  currentAddress().then(setServerAddress).catch(() => setServerAddress(null));
                }}
              />
            </>
          )}
          {signInError && <p className="mt-3 text-red-400">{signInError}</p>}
          <OtherSignIn mode="signin" />
          {!miniApp && <FarcasterSignIn onSignedIn={onFarcaster} />}
          <TermsNote action="signing in" />
          {reviewOn && (
            <ReviewCodeBox
              onSignedIn={() => {
                void refreshMe();
                currentAddress().then(setServerAddress).catch(() => setServerAddress(null));
              }}
            />
          )}
        </section>
        <Help />
        <About />
      </main>
    );
  }

  // The name and bio come a moment after the page. Their room is kept, so the tabs below do
  // not move while somebody is about to tap one.
  const reading = Boolean(myFid) && lookup === "reading";

  const panes: SettingsPane[] = [
    {
      id: "me",
      label: "Me",
      hint: "Your profile and Hearths",
      icon: "me",
      content: (
        <>
          {myFid ? (
            <YourSparks fid={myFid} />
          ) : (
            <section>
              <h2>Your Hearths</h2>
              <p className="set-lead">You can browse and boost Hearths. Opening a Hearth is invite-only while Sparkz is in beta.</p>
              <p className="mt-4"><Link href="/my-hearths" className="set-link">See your Hearths</Link></p>
            </section>
          )}
          <SongLog />
          {admin && <SettingsLink href="/admin" label="Admin" />}
          {!admin && viewer.realAdmin && <ViewAsSwitcher />}
        </>
      ),
    },
    {
      id: "wallet",
      label: "Wallet",
      hint: "Is it connected?",
      icon: "wallet",
      content: (
        <>
          <WalletPanel
            known={wallets}
            read={walletRead}
            added={added}
            canAdd={canAddWallets}
            onChanged={(w) => {
              setAdded(w);
              void refreshMe();
            }}
          />
          {myFid ? <HypersnapSigner fid={myFid} custody={custody ?? null} /> : null}
        </>
      ),
    },
    {
      id: "friends",
      label: "Friends",
      hint: "Find and follow people",
      icon: "friends",
      content: myFid ? (
        <FollowLists />
      ) : (
        <section>
          <h2>Friends</h2>
          <p className="set-lead">Friends uses Farcaster names, and you are not signed in with Farcaster. Sign in with it to find and follow people.</p>
          {miniApp ? (
            <button type="button" onClick={onMiniAppSignIn} className="btn-spark set-main mt-4">Sign in with Farcaster</button>
          ) : (
            <FarcasterSignIn onSignedIn={onFarcaster} />
          )}
          {signInError && <p className="mt-3 text-red-400">{signInError}</p>}
        </section>
      ),
    },
    {
      id: "sign-in",
      label: "Sign-in",
      hint: "Ways into your account",
      icon: "key",
      content: (
        <section>
          <h2>Sign-in</h2>
          <ul className="set-list">
            <SettingsRow label="Farcaster" value={shownUsername ? `@${shownUsername}` : myFid ? `Account ${myFid}` : "Not linked"} on={Boolean(myFid)} />
            <SettingsRow
              label="Wallet"
              value={wallets.length === 0 ? "None" : wallets.length === 1 ? shortAddr(wallets[0].address)! : `${wallets.length} wallets`}
              on={wallets.length > 0}
            />
          </ul>
          <div className="set-ways"><OtherSignIn mode="link" /></div>
          {serverFid === null && isAuthenticated && (
            <p className="mt-4 text-muted">{signInError ?? "Checking your sign-in..."}</p>
          )}
          <SignOutLink
            onDone={() => {
              setServerAddress(null);
              setServerFid(null);
              setServerAccountId(null);
            }}
          />
        </section>
      ),
    },
    {
      id: "privacy",
      label: "Privacy",
      hint: "Blocking, data and help",
      icon: "lock",
      content: (
        <>
          <section>
            <h2>Privacy</h2>
            <p className="set-lead">People you block cannot see your Hearths, and you will not see theirs.</p>
            <BlockedList />
            <SettingsLink href="/support" label="How reporting and blocking work" />
          </section>
          <Help />
          <About />
          <section className="set-danger">
            <h3>Delete</h3>
            <p className="text-muted">Removes what Sparkz stores about you.</p>
            <DeleteAccount />
          </section>
        </>
      ),
    },
  ];

  return (
    <WalletProviders>
      <main className="set mx-auto w-full max-w-5xl flex-1 px-4 pb-20">
        <SettingsHero
          round
          picture={shownPfp}
          name={shownName ?? (isReview ? "App Review account" : walletSession ? "Your account" : myFid ? (lookup === "reading" ? "Hello" : `Account ${myFid}`) : "Signed in")}
          line={
            <>
              {(shownUsername || reading) && <span className="block text-accent">{shownUsername ? `@${shownUsername}` : "\u00a0"}</span>}
              {(shownBio || reading) && <span className="set-hero-bio">{shownBio}</span>}
            </>
          }
        >
          <WalletPill known={wallets} read={walletRead} />
        </SettingsHero>
        {resultMessage && (
          <p role="status" className={`mb-6 ${signInResultIsError(signInResult) ? "text-red-400" : "text-muted"}`}>{resultMessage}</p>
        )}
        <SettingsTabs label="Your settings" panes={panes} />
      </main>
    </WalletProviders>
  );
}

function knownWallets(all: [string | null | undefined, string][]): KnownWallet[] {
  const out = new Map<string, KnownWallet>();
  for (const [address, from] of all) {
    if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) continue;
    if (!out.has(address.toLowerCase())) out.set(address.toLowerCase(), { address, from });
  }
  return [...out.values()];
}

function Help() {
  return (
    <section>
      <h3>Help and legal</h3>
      <SettingsLink href="/support" label="Support" />
      <SettingsLink href="/privacy" label="Privacy Policy" />
      <SettingsLink href="/terms" label="Terms of Use" />
    </section>
  );
}

// About Sparkz: in the iPhone app the header menu and footer are hidden, so the
// marketing pages live here under Me as one list (design brief A2; App Store
// guideline 4.2.2: an app should not be mainly marketing pages and links).
// On the website the header and footer already carry these, so it stays hidden.
function About() {
  return (
    <section>
      <h3>About Sparkz</h3>
      <ul className="hidden [html[data-shell=ios]_&]:block">
        {ABOUT.map((l) => (
          <li key={l.href}><SettingsLink href={l.href} label={l.label} /></li>
        ))}
        <li>
          <a href="https://github.com/bettercallzaal/sparkz/blob/main/NOTICE" target="_blank" rel="noreferrer" className="set-go">
            Open-source notices
            <span aria-hidden>&rsaquo;</span>
          </a>
        </li>
      </ul>
      {/* The Reown line is required by the Reown and WalletConnect Community Licenses (see
          NOTICE). The web footer carries it too; the footer is hidden in the iPhone app. */}
      <p className="text-[15px] text-muted">
        Version {appVersionLabel()}. Wallet connection: Portions © 2025 Reown, Inc. All Rights Reserved.
      </p>
    </section>
  );
}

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
  address?: string | null;
};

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
      className="set-btn mt-8"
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

function SettingsRow({ label, value, on }: { label: string; value: string; on: boolean }) {
  return (
    <li>
      <span className={on ? "spark-dot spark-dot-still" : "set-dot-off"} aria-hidden />
      <span className="flex-1">{label}</span>
      <span className="truncate text-muted">{value}</span>
    </li>
  );
}

function SettingsLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="set-go">
      {label}
      <span aria-hidden>&rsaquo;</span>
    </Link>
  );
}
