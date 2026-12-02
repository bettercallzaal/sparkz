import { hatClaimRedirect } from "@/lib/hat-claim";

// Only /c/sparkz/hat forwards; any other Hearth's /hat stays a 404.
async function handle(_req: Request, ctx: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await ctx.params;
  if (slug !== "sparkz") return new Response("Not found", { status: 404 });
  return hatClaimRedirect();
}

export const GET = handle;
export const HEAD = handle;
