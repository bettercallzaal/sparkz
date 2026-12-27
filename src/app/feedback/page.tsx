import type { Metadata } from "next";
import { canonicalOrigin } from "@/lib/origin";
import { feedbackEnabled } from "@/lib/feedback";
import HearthDrift from "@/app/_components/HearthDrift";
import FeedbackForm from "./FeedbackForm";
import "../pages.css";

export const metadata: Metadata = {
  title: "Feedback - Sparkz",
  description: "Tell the Sparkz team what is broken, confusing or missing. No account needed.",
  alternates: { canonical: `${canonicalOrigin()}/feedback` },
};

// Whether the form is on is read from the server on each visit.
export const dynamic = "force-dynamic";

const ISSUES = "https://github.com/bettercallzaal/sparkz/issues";

export default function FeedbackPage() {
  const on = feedbackEnabled();
  return (
    <main className="pg pg-split">
      <div className="pg-words">
        <h1>Tell us what you think.</h1>
        <p className="pg-lead">Something broken, confusing or missing? Tell us in your own words.</p>
        {on ? (
          <>
            <FeedbackForm />
            <p className="pg-small">
              Use GitHub?{" "}
              <a href={ISSUES} target="_blank" rel="noopener noreferrer" className="pg-link">
                See all feedback there
              </a>
              .
            </p>
          </>
        ) : (
          <>
            <a href={ISSUES} target="_blank" rel="noopener noreferrer" className="btn-spark mt-8">
              Post it on GitHub
            </a>
            <p className="pg-small">It opens our issues page. You need a free GitHub account to post there.</p>
          </>
        )}
      </div>
      <HearthDrift />
    </main>
  );
}
