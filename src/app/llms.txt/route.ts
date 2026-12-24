import { llmsTxt } from "@/lib/features";
import { loadPublicHearths } from "@/lib/public-hearths";

// GET /llms.txt - the short index for agents (llmstxt.org v2.1): an H1, a one-line
// summary, a Base URL, then lists of links to plain-markdown docs and the public Hearths.
// The Hearth list is read per request from the same public read the home page uses, so it
// never lists drafts or pending sparks and cannot go stale. A failed read lists none.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const hearths = await loadPublicHearths();
  return new Response(llmsTxt(hearths), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=300",
    },
  });
}
