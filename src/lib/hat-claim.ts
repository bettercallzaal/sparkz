// ORD-1226: per-Hearth hat claim links. Each Hearth can have its own short link,
// /c/<slug>/hat, that forwards to its hat claim page. Only the sparkz Hearth has one
// today. Follow-up: store the target on the Hearth so its owner can change it without
// a deploy.
//
// A route handler, not a next.config redirect, because config redirects append any
// unmatched incoming query to the destination; this answers the exact URL whatever the
// request carries. Temporary (307) so a target can change later without browsers
// caching the old one.
const HEARTH_HAT_CLAIM_URLS: Record<string, string> = {
  sparkz:
    "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff",
};

export function hatClaimUrl(slug: string): string | null {
  return Object.hasOwn(HEARTH_HAT_CLAIM_URLS, slug) ? HEARTH_HAT_CLAIM_URLS[slug] : null;
}

// A Hearth with no hat link answers a plain 404, never a broken redirect.
export function hatClaimResponse(slug: string): Response {
  const url = hatClaimUrl(slug);
  if (!url) return new Response("No hat for this Hearth yet", { status: 404 });
  return new Response(null, { status: 307, headers: { Location: url } });
}
