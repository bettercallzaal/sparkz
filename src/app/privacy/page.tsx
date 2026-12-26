import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";

const BASE = canonicalOrigin();
const UPDATED = "24 December 2026";

export const metadata: Metadata = {
  title: "Privacy - Sparkz",
  description: "What Sparkz collects, why, who else handles it, and how to have it removed.",
  alternates: { canonical: `${BASE}/privacy` },
};

// Plain privacy policy for the website and the iOS app (the app loads this site).
// Written from what the code actually stores (Zaal, 2026-11-19, for the public
// TestFlight beta). If a route starts collecting something new, update this page.
const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: "What we collect",
    body: [
      "Email address, if you join the waitlist or start a Hearth with an email.",
      "Your Farcaster ID (FID) and public profile details such as username and avatar, if you sign in with Farcaster.",
      "Your wallet address, if you sign in with a wallet. We never see or store private keys.",
      "A Sparkz account, if you sign in with Apple, Google, GitHub or an email code, or link one of those to Farcaster or a wallet. It holds an account ID and each way you sign in: Apple, Google or GitHub's user ID for you, your email address for email sign-in, and your FID or wallet address if linked. We keep it so you can sign back in the same way and so your Hearths and boosts stay yours.",
      "While an email code waits to be typed, we keep a keyed hash of your email and of the code, never the code itself. It expires after 10 minutes and is deleted when used or after 5 wrong tries.",
      "What you put into a Hearth: its name, bio, links, tags, images you upload, and boosts or backing you record. Hearth pages are public, so treat this as public content. Anyone can look around Sparkz without signing in; boosting needs sign-in.",
      "A nickname, who can see it, and who can see each of your wallets, if you set them on the Me page. Wallets start as private.",
      "When you boost or back a Hearth, your nickname shows on that Hearth's page and in the live feed, for past boosts too. If you have no nickname, or the person looking is not allowed to see it, your Farcaster username shows instead. Turn on Private backer on the Me page to show as a number, to the Hearth's owner too.",
      "A one-way hash of your IP address, used only to rate-limit actions like boosting. We do not store the IP itself.",
    ],
  },
  {
    heading: "Cookies",
    body: [
      "When you sign in we set one session cookie so you stay signed in. It lasts up to 7 days and is removed when you sign out.",
      "We do not use advertising cookies or third-party analytics trackers.",
      "When usage counting is on, Vercel Web Analytics counts page views, sign-ups, returning visits, Hearth views and boosts with no cookies and without your name, FID, wallet, email or IP address. It is off in the iOS app and when your browser sends Do Not Track or Global Privacy Control.",
    ],
  },
  {
    heading: "Why we use it",
    body: [
      "To run Sparkz: sign you in, show your Hearths, record boosts, and stop spam.",
      "To tell waitlist members when Sparkz opens to them.",
      "We do not sell your data and do not use it for advertising.",
    ],
  },
  {
    heading: "Who else handles it",
    body: [
      "Vercel hosts the site and stores uploaded images. Neon hosts the database.",
      "Farcaster, Reown (wallet connection), Apple, Google and GitHub handle sign-in on their side; their own policies apply there. Resend sends the email sign-in code.",
      "Some Hearth pages show public data pulled from Farcaster or Audius.",
    ],
  },
  {
    heading: "Beta testing",
    body: [
      "If you test the iOS app through TestFlight, Apple shares crash reports and the feedback and screenshots you choose to send. Apple's TestFlight terms cover that data.",
    ],
  },
  {
    heading: "Removing your data",
    body: [
      "To remove what Sparkz stores about you, use Delete your Sparkz data on the Me page. It removes your Sparkz account and every way to sign in to it, including a stored email address, your team sign-ups, your nickname and who-can-see settings, your Private backer setting, the reports you filed, the people you blocked, your name on Sparks you lit, the email and IP hash saved when you opened a Hearth, and anything on Sparkz that links your boosts and backings (amount, provider and transaction) to you. Your on-chain records and your wallet stay as they are. Give any Hearth you own to someone, or put it to sleep, first.",
      "Some things are not tied to a sign-in, so the button cannot find them: your waitlist email, and boosts made before Sparkz asked you to sign in, where you typed a name or email instead. Send us a direct message on Farcaster with the email or name you used (and the Hearth, for a boost) and we will delete them. Please do not post your email in a public GitHub issue. The same goes for a Hearth you own: message us and we will remove it.",
    ],
  },
  {
    heading: "Children",
    body: ["Sparkz is not meant for children under 13, and we do not knowingly collect their data."],
  },
  {
    heading: "Changes",
    body: ["If this policy changes, we update this page and the date at the top."],
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16 space-y-10">
      <section>
        <h1 className="text-4xl font-bold mb-3">Privacy</h1>
        <p className="text-muted text-sm">Last updated {UPDATED}.</p>
        <p className="text-muted leading-relaxed mt-4">
          Sparkz is open source and part of The ZAO. This page covers trysparkz.com and the
          Sparkz iOS app, which loads the same site.
        </p>
      </section>

      {SECTIONS.map((s) => (
        <section key={s.heading}>
          <h2 className="font-bold text-lg mb-3">{s.heading}</h2>
          <ul className="space-y-2">
            {s.body.map((line) => (
              <li key={line} className="flex gap-3 text-sm">
                <span className="text-muted shrink-0" aria-hidden="true">
                  -
                </span>
                <span className="text-muted leading-relaxed">{line}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="text-sm text-muted">
        Contact:{" "}
        <a
          href="https://github.com/bettercallzaal/sparkz/issues"
          target="_blank"
          rel="noreferrer"
          className="text-accent-3 hover:underline"
        >
          github.com/bettercallzaal/sparkz/issues
        </a>
        . Back to{" "}
        <Link href="/" className="text-accent-3 hover:underline">
          Sparkz
        </Link>
        .
      </section>
    </main>
  );
}
