import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import HearthDrift from "@/app/_components/HearthDrift";
import "../pages.css";
import "../words.css";
import { OnboardingReopen } from "@/app/_components/Onboarding";

const BASE = canonicalOrigin();

export const metadata: Metadata = {
  title: "Support - Sparkz",
  description: "How to report content, block a person, delete your data, and reach the Sparkz team.",
  alternates: { canonical: `${BASE}/support` },
};

const ISSUES = "https://github.com/bettercallzaal/sparkz/issues";

const SECTIONS = [
  {
    heading: "Report content",
    body:
      "On any Hearth or Spark, open the menu and choose Report, then pick a reason. Reports go to the Sparkz team only. We review every report within 24 hours and remove content that breaks the Terms of Use, along with the account that posted it where needed.",
  },
  {
    heading: "Block a person",
    body:
      "Open the menu on their Hearth or Spark and choose Block. Blocked people are hidden from you. You can see and undo your blocks on the Me page, under Blocked.",
  },
  {
    heading: "Delete your data",
    body:
      "Open the Me page and choose Delete your Sparkz data. On the website it helps you email us at info@thezao.com. In the Sparkz app you can delete it there. Give any live Hearth you own to someone, or put it to sleep, first.",
  },
];

// Read per request: the pictures beside the words leave out anybody the viewer blocked.
export const dynamic = "force-dynamic";

export default function SupportPage() {
  return (
    <main className="pg pg-split">
      <div className="pg-words">
        <h1>Support</h1>
        <p className="pg-lead">
          Sparkz is The ZAO&apos;s home for ZAO projects. Need help, or want to report something? Start here.
        </p>

        <div className="asks">
          {SECTIONS.map((s) => (
            <section key={s.heading}>
              <h2>{s.heading}</h2>
              <p>{s.body}</p>
            </section>
          ))}

          <section>
            <h2>New to Sparkz?</h2>
            <OnboardingReopen />
          </section>

          <section>
            <h2>Contact the team</h2>
            <p>
              Send questions or problems to{" "}
              <a href={ISSUES} target="_blank" rel="noreferrer" className="pg-link [overflow-wrap:anywhere]">
                github.com/bettercallzaal/sparkz/issues
              </a>
              .
            </p>
          </section>
        </div>

        <p className="pg-small">
          Read the{" "}
          <Link href="/terms" className="pg-link">
            Terms of Use
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" className="pg-link">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
      <HearthDrift />
    </main>
  );
}
