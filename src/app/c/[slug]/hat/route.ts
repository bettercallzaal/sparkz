import { hearthHatResponse } from "@/lib/hearth-hat-claim";

// /c/<slug>/hat forwards to that Hearth's configured hat claim link, or 404s.
async function handle(_req: Request, ctx: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await ctx.params;
  return hearthHatResponse(slug);
}

export const GET = handle;
export const HEAD = handle;
