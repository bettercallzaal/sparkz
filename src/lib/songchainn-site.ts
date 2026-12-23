// SONGCHAINN lives at songchainn.com since 23 Dec 2026. Its old address, songchainn.xyz, lapsed
// and shows a registrar page, but Hearths, Sparks and embeds saved before then still hold it,
// so every stored songchainn.xyz link is opened at the same page on the new address.
// www is the address that answers; songchainn.com itself redirects to it.
export const SONGCHAINN_SITE = "https://www.songchainn.com";
export const SONGCHAINN_HEARTH = "/c/songchainn";

const LAPSED_HOST = "songchainn.xyz";

/**
 * Where a stored link should go today: the same page on songchainn.com. The link is read with
 * URL, so a dot after the host, a subdomain, a port or encoded letters cannot slip past. Every
 * other link comes back exactly as given.
 */
export function songchainnLink(url: string): string {
  if (!URL.canParse(url)) return url;
  const { protocol, hostname, pathname, search, hash } = new URL(url);
  if (protocol !== "https:" && protocol !== "http:") return url;
  const host = hostname.replace(/\.+$/, "");
  if (host !== LAPSED_HOST && !host.endsWith(`.${LAPSED_HOST}`)) return url;
  return `${SONGCHAINN_SITE}${pathname === "/" ? "" : pathname}${search}${hash}`;
}
