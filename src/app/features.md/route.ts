import { CANONICAL_URL } from "@/lib/origin";
import { featuresMarkdown } from "@/lib/features";

// GET /features.md - the plain markdown twin of /features, from the same data. The Link
// header points back to the HTML page and to /llms.txt, as llmstxt.org v2.1 suggests.
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(featuresMarkdown(), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=3600",
      link: `<${CANONICAL_URL}/features>; rel="canonical", <${CANONICAL_URL}/llms.txt>; rel="describedby"`,
    },
  });
}
