import { z } from "zod";

// Feedback without a GitHub account (Collin, 22 Dec 2026: "if i was a non technical user
// that doesn't even know how github works i will end up withholding my feedback"). The form
// at /feedback posts here and Sparkz opens the GitHub issue itself.
//
// Off until SPARKZ_FEEDBACK_GITHUB_TOKEN is set: a fine-grained token for this repo only,
// with Issues read and write and nothing else.

const REPO = "bettercallzaal/sparkz";

export const feedbackSchema = z
  .object({
    text: z.string().trim().min(5).max(3000),
    // Shown in public with the feedback, so the form says so.
    name: z.string().trim().max(60).optional(),
  })
  .strict();

export type Feedback = z.infer<typeof feedbackSchema>;

// A token with a space or line break inside it was pasted wrong. It counts as unset: sent as
// a header it fails with an error that quotes it.
function feedbackToken(): string | null {
  const token = process.env.SPARKZ_FEEDBACK_GITHUB_TOKEN?.trim();
  return token && !/\s/.test(token) ? token : null;
}

export function feedbackEnabled(): boolean {
  return feedbackToken() !== null;
}

// Anyone can type here, so none of it may act on GitHub: it goes in a code block, which
// turns off mentions, links, images and HTML. The fence is longer than any run of backticks
// inside, so the text cannot close it.
function plainBlock(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}text\n${text}\n${fence}`;
}

// GitHub does not turn mentions in a title into notifications, but an "@name" there still
// reads as one, so it is dropped. A web address can turn into a link
// where the title is copied, such as an email, so it is taken out too.
function titleFrom(text: string): string {
  const line = text.replace(/[\s\u0000-\u001f]+/g, " ").replace(/@/g, "").replace(/(https?:\/\/|www\.)\S+/gi, "[link]").trim();
  return `feedback: ${line.length > 70 ? `${line.slice(0, 67).trimEnd()}...` : line}`;
}

export function feedbackIssue(f: Feedback): { title: string; body: string } {
  const parts = ["Sent from the feedback form on trysparkz.com.", plainBlock(f.text)];
  if (f.name) parts.push("From:", plainBlock(f.name.replace(/\s+/g, " ")));
  return { title: titleFrom(f.text), body: parts.join("\n\n") };
}

/** Opens the issue. Throws when GitHub refuses, so nobody is told it arrived when it did not. */
export async function sendFeedback(f: Feedback): Promise<void> {
  const token = feedbackToken();
  if (!token) throw new Error("feedback is not configured");
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: "POST",
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "sparkz-feedback",
      "x-github-api-version": "2022-11-28",
    },
    body: JSON.stringify(feedbackIssue(f)),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const refused = new Error("GitHub refused the issue");
    refused.name = `GitHubStatus${res.status}`;
    throw refused;
  }
}
