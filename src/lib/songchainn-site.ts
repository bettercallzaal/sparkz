// songchainn.xyz lapsed in December 2026 and shows a registrar page, while SONGCHAINN itself
// still runs at its Vercel address. Until the domain is back, Sparkz reads its feeds and opens
// its player there, and every link to the site goes to the SONGCHAINN Hearth instead (IMan,
// 19 Dec 2026). When it is back, set this to "https://www.songchainn.xyz" and have
// songchainnLink() return what it is given.
export const SONGCHAINN_SITE = "https://songchainn2.vercel.app";
export const SONGCHAINN_HEARTH = "/c/songchainn";

const LAPSED = /^https?:\/\/(?:www\.)?songchainn\.xyz(?=[/?#]|$)/i;

/** Where a stored link should go today: a player still plays, any other page opens the Hearth. */
export function songchainnLink(url: string): string {
  if (!LAPSED.test(url)) return url;
  const path = url.replace(LAPSED, "");
  return /^\/embed\/[a-z0-9-]+\/[a-z0-9-]+\/?$/.test(path) ? SONGCHAINN_SITE + path : SONGCHAINN_HEARTH;
}
