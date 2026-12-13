// Feedback goes to the public GitHub issues page (ORD-1537). Kept in a plain
// module, not in MobileNav: a server component that imports a value from a
// "use client" file gets a client reference, not the string.
export const FEEDBACK_URL = "https://github.com/bettercallzaal/sparkz/issues";

// ORD-1294 v1: a prefilled "new issue" link on the feedback form
// (.github/ISSUE_TEMPLATE/feedback.yml). GitHub issue forms take a field's id as a
// query param, so the page link lands in "link" and the textarea "better" starts with
// a short prompt. No backend and no secret: it only builds a URL.
export const FEEDBACK_TEMPLATE = "feedback.yml";
export const FEEDBACK_PROMPT = "What happened: ";
const MAX_NAME = 80;

export type FeedbackContext = {
  /** The page the person was on. Only https links are passed on. */
  pageUrl?: string | null;
  /** The Hearth's name, used in the issue title. */
  hearthName?: string | null;
};

export function feedbackIssueUrl(ctx: FeedbackContext = {}): string {
  const params = new URLSearchParams({ template: FEEDBACK_TEMPLATE });
  const name = (ctx.hearthName ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  params.set("title", name ? `feedback: ${name}` : "feedback: ");
  params.set("better", FEEDBACK_PROMPT);
  const page = (ctx.pageUrl ?? "").trim();
  if (/^https:\/\/\S+$/.test(page)) params.set("link", page);
  return `${FEEDBACK_URL}/new?${params.toString()}`;
}
