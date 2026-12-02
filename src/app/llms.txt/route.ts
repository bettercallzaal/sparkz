import { llmsTxt } from "@/lib/features";

// GET /llms.txt - the short index for agents (llmstxt.org v2.1): an H1, a one-line
// summary, a Base URL, then lists of links to plain-markdown docs.
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(llmsTxt(), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
