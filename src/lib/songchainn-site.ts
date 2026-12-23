// SONGCHAINN lives at songchainn.com since 23 Dec 2026. Its old address, songchainn.xyz, lapsed
// and shows a registrar page, but Hearths, Sparks and embeds saved before then still hold it,
// so every stored songchainn.xyz link is opened at the same page on the new address.
// www is the address that answers; songchainn.com itself redirects to it.
export const SONGCHAINN_SITE = "https://www.songchainn.com";
export const SONGCHAINN_HEARTH = "/c/songchainn";

const LAPSED = /^https?:\/\/(?:www\.)?songchainn\.xyz(?=[/?#]|$)/i;

/** Where a stored link should go today: the same page on songchainn.com. */
export function songchainnLink(url: string): string {
  return url.replace(LAPSED, SONGCHAINN_SITE);
}
