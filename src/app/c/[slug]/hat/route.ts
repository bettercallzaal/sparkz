import { hatClaimResponse } from "@/lib/hat-claim";

// ORD-1226: /c/<slug>/hat forwards to that Hearth's hat claim page.
async function handle(_req: Request, ctx: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await ctx.params;
  return hatClaimResponse(slug);
}

export const GET = handle;
export const HEAD = handle;
