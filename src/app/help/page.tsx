import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import HearthDrift from "@/app/_components/HearthDrift";
import "../pages.css";
import "../words.css";

const BASE = canonicalOrigin();

export const metadata: Metadata = {
  title: "Help - Sparkz",
  description: "Short answers about Sparkz: Hearths, Sparks, Boost, opening a Hearth, and your data.",
  alternates: { canonical: `${BASE}/help` },
};

// Every answer restates copy the app already shows; the comment on each names the file it
// comes from. Add no claim here that the app does not already make.
const FAQ: { q: string; a: string }[] = [
  {
    // src/app/page.tsx (hero)
    q: "What is Sparkz?",
    a: "Sparkz is The ZAO's home for ZAO projects. Every project gets a Hearth: one home for the people who back it, help it and show up for it.",
  },
  {
    // src/app/page.tsx (GOALS, "Back the work")
    q: "What is a Hearth?",
    a: "A Hearth is a ZAO project's home on Sparkz, where people back the show, the festival, the music.",
  },
  {
    // src/app/_components/SparksPanel.tsx (empty state)
    q: "What is a Spark?",
    a: "A Spark is an event on a Hearth: a launch moment, a drop, a bounty, a show.",
  },
  {
    // src/app/_components/BoostForm.tsx (signed-out and done states); src/app/c/[slug]/page.tsx (Backers)
    q: "What does Boost do?",
    a: "Boost backs a Hearth. Sign in, then tap Boost on the Hearth's page, no wallet needed. Once you boost, you are in the data.",
  },
  {
    // src/app/_components/BoostForm.tsx (private alpha state); src/lib/alpha-access.ts (ALPHA_LOCK)
    q: "Why is Boost closed for me?",
    a: "Boost is open to anyone who signs in. If you see a private testing message instead, Boost is closed for testing for a while. Join the waitlist and we will tell you when it opens again.",
  },
  {
    // src/app/page.tsx (GOALS); src/app/demo/page.tsx
    q: "Do I need a wallet?",
    a: "No. You can explore Hearths and back the work without a wallet.",
  },
  {
    // src/app/_components/BoostForm.tsx (signed-out state)
    q: "Do I need to sign in to look around?",
    a: "No. Anyone can look around without signing in. You sign in on the Me page to boost.",
  },
  {
    // src/app/start/page.tsx
    q: "How do I open a Hearth for my project?",
    a: "Hearths open by invitation: join The ZAO, then propose your project, and Zaal approves who opens it. If you are not on the list yet, join the waitlist and we will reach out.",
  },
  {
    // src/app/start/page.tsx; src/app/page.tsx (GOALS, "Owned by its people")
    q: "Is Sparkz open source?",
    a: "Yes. The code is open, so any other collective can fork it for their own.",
  },
  {
    // src/app/support/page.tsx
    q: "How do I report something or block a person?",
    a: "Open the menu on a Hearth or Spark and choose Report or Block. The Support page has the details.",
  },
  {
    // src/app/support/page.tsx
    q: "How do I delete my data?",
    a: "Open the Me page and choose Delete your Sparkz data. On the website it helps you email us at info@thezao.com. In the Sparkz app you can delete it there. Give any live Hearth you own to someone, or put it to sleep, first.",
  },
];

// Read per request: the pictures beside the words leave out anybody the viewer blocked.
export const dynamic = "force-dynamic";

export default function HelpPage() {
  return (
    <main className="pg pg-split">
      <div className="pg-words">
        <h1>Help</h1>
        <p className="pg-lead">
          Looking for a project?{" "}
          <Link href="/search" className="pg-link">
            Search Hearths
          </Link>{" "}
          or{" "}
          <Link href="/explore" className="pg-link">
            explore them all
          </Link>
          .
        </p>

        <dl className="asks">
          {FAQ.map((item) => (
            <div key={item.q}>
              <dt>{item.q}</dt>
              <dd>{item.a}</dd>
            </div>
          ))}
        </dl>

        <p className="pg-lead">
          Still stuck? See{" "}
          <Link href="/support" className="pg-link">
            Support
          </Link>{" "}
          to reach the team.
        </p>
      </div>
      <HearthDrift />
    </main>
  );
}
