// ORD-1226: the hat claim link, hardcoded for now. Follow-up: read it from the admin
// settings panel once #493 merges. A route handler, not a next.config redirect, because
// config redirects append any unmatched incoming query to the destination; this answers
// the exact URL whatever the request carries. Temporary (307) so the target can change
// later without browsers caching the old one.
export const HAT_CLAIM_URL =
  "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff";

export function hatClaimRedirect(): Response {
  return new Response(null, { status: 307, headers: { Location: HAT_CLAIM_URL } });
}
