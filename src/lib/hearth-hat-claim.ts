// ORD-1254: per-Hearth hat claim links. /c/<slug>/hat forwards (307) to the claim link
// configured here for that Hearth; a Hearth with no entry answers 404. This is the one
// place the claim URL lives. A route handler answers the exact URL, ignoring any incoming
// query (a next.config redirect would append it). Temporary (307) so the target can change
// later without browsers caching the old one.
export const HEARTH_HAT_CLAIM_URLS: Readonly<Record<string, string>> = {
  // Sparkz Alpha hat.
  sparkz:
    "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff",
};

export function hearthHatClaimUrl(slug: string): string | null {
  return Object.prototype.hasOwnProperty.call(HEARTH_HAT_CLAIM_URLS, slug)
    ? HEARTH_HAT_CLAIM_URLS[slug]
    : null;
}

export function hearthHatResponse(slug: string): Response {
  const url = hearthHatClaimUrl(slug);
  if (!url) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 307, headers: { Location: url } });
}
