import type { Metadata } from "next";
import { canonicalOrigin } from "@/lib/origin";
import { feedbackEnabled } from "@/lib/feedback";
import FeedbackForm from "./FeedbackForm";

export const metadata: Metadata = {
  title: "Feedback - Sparkz",
  description: "Tell the Sparkz team what is broken, confusing or missing. No account needed.",
  alternates: { canonical: `${canonicalOrigin()}/feedback` },
};

// Whether the form is on is read from the server on each visit.
export const dynamic = "force-dynamic";

export default function FeedbackPage() {
  const on = feedbackEnabled();
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Feedback</h1>
      <p className="mt-2 text-sm text-muted">
        Something broken, confusing or missing? Tell us in your own words.
      </p>
      {on && <FeedbackForm />}
      <p className="mt-6 text-sm text-muted">
        {on ? "Use GitHub? " : "Post it on our "}
        <a
          href="https://github.com/bettercallzaal/sparkz/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-3 hover:underline"
        >
          {on ? "See all feedback there" : "GitHub issues page"}
        </a>
        .
      </p>
    </main>
  );
}
