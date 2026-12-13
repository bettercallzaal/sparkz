import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FEEDBACK_PROMPT, FEEDBACK_TEMPLATE, FEEDBACK_URL, feedbackIssueUrl } from "./feedback-url";

// ORD-1294: the Feedback button on every Hearth page and in the footer opens a prefilled
// GitHub issue on the feedback form.
function parse(href: string) {
  const url = new URL(href);
  return { url, q: url.searchParams };
}

test("with no context it opens the feedback form with the prompt", () => {
  const { url, q } = parse(feedbackIssueUrl());
  assert.equal(`${url.origin}${url.pathname}`, `${FEEDBACK_URL}/new`);
  assert.equal(q.get("template"), FEEDBACK_TEMPLATE);
  assert.equal(q.get("title"), "feedback: ");
  assert.equal(q.get("better"), FEEDBACK_PROMPT);
  assert.equal(q.has("link"), false);
});

test("a Hearth name goes in the title and the page URL in the link field", () => {
  const { q } = parse(
    feedbackIssueUrl({ hearthName: "WaveWarZ & Friends?", pageUrl: "https://trysparkz.com/c/wavewarz" }),
  );
  assert.equal(q.get("title"), "feedback: WaveWarZ & Friends?");
  assert.equal(q.get("link"), "https://trysparkz.com/c/wavewarz");
});

test("special characters stay inside their own params", () => {
  const href = feedbackIssueUrl({ hearthName: "a&template=evil.yml#x" });
  const { q } = parse(href);
  assert.equal(q.get("template"), FEEDBACK_TEMPLATE);
  assert.equal(q.getAll("template").length, 1);
  assert.equal(q.get("title"), "feedback: a&template=evil.yml#x");
  assert.ok(!href.includes("#"), "a raw # would cut the URL");
});

test("the name is trimmed, single-spaced and capped", () => {
  const { q } = parse(feedbackIssueUrl({ hearthName: `  two\n  words ${"x".repeat(200)}` }));
  const title = q.get("title") ?? "";
  assert.ok(title.startsWith("feedback: two words x"));
  assert.ok(title.length <= "feedback: ".length + 80);
});

test("only https page links are passed on", () => {
  for (const bad of ["javascript:alert(1)", "http://trysparkz.com/c/x", "https://a b", "", null]) {
    assert.equal(parse(feedbackIssueUrl({ pageUrl: bad })).q.has("link"), false, String(bad));
  }
});

test("every prefilled field id exists in the feedback form", () => {
  const form = readFileSync(
    new URL("../../../.github/ISSUE_TEMPLATE/feedback.yml", import.meta.url),
    "utf8",
  );
  for (const id of ["better", "link"]) {
    assert.ok(
      form.split("\n").some((line) => line.trim() === `id: ${id}`),
      `feedback.yml has no field "${id}"`,
    );
  }
});

test("the footer and the Hearth page both use the builder", () => {
  const footer = readFileSync(new URL("./Footer.tsx", import.meta.url), "utf8");
  assert.ok(footer.includes("feedbackIssueUrl("), "footer");
  const hearth = readFileSync(new URL("../c/[slug]/page.tsx", import.meta.url), "utf8");
  assert.ok(hearth.includes("feedbackIssueUrl({"), "Hearth page");
  assert.ok(hearth.includes("hearthName: hearth.name"), "Hearth page passes the name");
});
