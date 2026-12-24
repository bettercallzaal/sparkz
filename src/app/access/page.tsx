import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";

const BASE = canonicalOrigin();

export const metadata: Metadata = {
  title: "What you can do - Sparkz",
  description: "What you can do on Sparkz signed out, with an email, with a crypto wallet, with Farcaster, or with Google, Apple or GitHub.",
  alternates: { canonical: `${BASE}/access` },
};

// Like a pricing page, but for how you sign in (Zaal, 25 Nov call: "if you link this, you
// get these check mark features"). Keep each row true to the code it names:
//   boost        /api/boost       session FID or wallet address
//   my activity  MyHome panels    session FID only
//   My Hearths   /api/me/hearths  FID, wallet or account (Apple, Google, GitHub)
//   team, list   /api/team, /api/waitlist   public, no sign-in
//   hats         FirstHat         the visitor's own wallet signs the claim
//   sign-in      OtherSignIn hides the web buttons in the iPhone app. The App Store has 1.0.1
//                (checked 23 Dec 2026); native Apple comes in 1.0.2. Update the account
//                column when 1.0.2 is on the Store.
//   open Hearth  admin-created
//   run Hearth   requireHearthOwner, canManageHearth   session FID equal to owner_fid, or
//                session wallet equal to owner_wallet (no Farcaster needed)
export type Tier = "out" | "email" | "wallet" | "farcaster" | "account";

export const TIERS: { key: Tier; name: string; how: string }[] = [
  { key: "out", name: "Just looking", how: "No sign-in" },
  { key: "email", name: "With an email", how: "Join the list" },
  { key: "wallet", name: "Crypto wallet", how: "Sign in with your wallet" },
  { key: "farcaster", name: "Farcaster", how: "Sign in with Farcaster" },
  { key: "account", name: "Google, Apple or GitHub", how: "On the website. Not in the App Store iPhone app yet" },
];

export const ROWS: { feature: string; tiers: Tier[]; note?: string }[] = [
  { feature: "Browse every Hearth and Spark", tiers: ["out", "email", "wallet", "farcaster", "account"] },
  { feature: "Join the Sparkz list", tiers: ["out", "email", "wallet", "farcaster", "account"] },
  { feature: "Join a Spark's team", tiers: ["out", "email", "wallet", "farcaster", "account"], note: "Add your name and a crypto wallet address for your credit" },
  { feature: "Boost a Hearth", tiers: ["wallet", "farcaster", "account"], note: "Free, one boost per Hearth" },
  { feature: "Claim the free ZAO Member hat", tiers: ["wallet"], note: "Opens soon. The hat is free. You will confirm first and cover a tiny network fee, under a cent" },
  { feature: "See your activity and backings on Me", tiers: ["farcaster"] },
  { feature: "See the Hearths you back on My Hearths", tiers: ["wallet", "farcaster", "account"] },
  { feature: "Open a Hearth", tiers: [], note: "Admins create Hearths" },
  { feature: "Run your Hearth: Sparks, bounties, settings", tiers: ["wallet", "farcaster"], note: "Hearth owners, by the crypto wallet or Farcaster account that owns the Hearth" },
];

// Drawn marks, not text symbols: an SVG tick for yes and a short line for no.
function Mark({ on }: { on: boolean }) {
  return on ? (
    <svg role="img" aria-label="yes" viewBox="0 0 16 16" className="inline-block h-4 w-4 text-accent-3">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg role="img" aria-label="no" viewBox="0 0 16 16" className="inline-block h-4 w-4 text-muted">
      <path d="M6 8h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function AccessPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-2xl font-medium">What you can do</h1>
        <p className="text-muted leading-relaxed">
          Anyone can look around. Signing in opens more. Here is what each way in gets you.
        </p>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-white/10">
              <th className="py-3 pr-3 text-left font-medium" scope="col">
                <span className="sr-only">Feature</span>
              </th>
              {TIERS.map((t) => (
                <th key={t.key} className="px-2 py-3 text-center align-bottom font-medium" scope="col">
                  <div>{t.name}</div>
                  <div className="text-xs font-normal text-muted">{t.how}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.feature} className="border-b border-white/5">
                <th className="py-3 pr-3 text-left font-normal" scope="row">
                  <div>{r.feature}</div>
                  {r.note ? <div className="text-xs text-muted">{r.note}</div> : null}
                </th>
                {TIERS.map((t) => (
                  <td key={t.key} className="px-2 py-3 text-center text-base">
                    <Mark on={r.tiers.includes(t.key)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="space-y-2 text-sm text-muted">
        <p>
          Sparkz never asks for a secret recovery phrase or a password for your money. Anything that costs money,
          even a tiny fee, asks you to confirm first.
        </p>
        <p>
          Questions? See{" "}
          <Link href="/support" className="text-accent-3 hover:underline">
            Support
          </Link>
          .
        </p>
      </section>
    </main>
  );
}
