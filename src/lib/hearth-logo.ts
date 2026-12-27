// One answer to "what picture does this Hearth show", used by every avatar on the site.
// Zaal, 14 Nov 2026: "no logos show up i want that in asap". Before this, only the Hearth
// page passed a picture, and it read metadata.image alone, which no live Hearth had set.
//
// Order: a picture the owner uploaded (metadata.image), then a token logo brought in from
// Empire (metadata.logo_uri, set on ZABAL and ZABAL Gamez), then a logo bundled in this
// repo for the ZAO Hearths (public/hearths), then none (Avatar draws the initial).

// Logos copied from the ZAO's own repos (coc-concertz, zaostock, zaoweb) into public/.
export const BUILT_IN_LOGOS: Readonly<Record<string, string>> = {
  "coc-concertz": "/hearths/coc-concertz.jpeg",
  "zao-festivals": "/hearths/zao-festivals.png",
  "zao-devz": "/hearths/zao-devz.png",
  sparkz: "/brand/sparkz-logo.png",
  // SONGCHAINN's own icon, from imanafrikah-base-eth/songchainn2 public/apple-touch-icon.png.
  songchainn: "/hearths/songchainn.png",
  // The Spark Disc by anisa27, winner of poidh bounty 1568, from bettercallzaal/zoostr #281.
  zoostr: "/hearths/zoostr.png",
  // The ZAO Fractal app's own icon.
  "zao-fractal": "/hearths/zao-fractal.png",
};

// Pictures hot-linked from a project's own website break whenever that site is down (the
// SONGCHAINN Hearth's picture was songchainn.xyz/apple-touch-icon.png, broken while the
// domain was parked, Dec 2026). For a Hearth with a bundled logo, a picture on one of these
// hosts is replaced by the bundled copy, which cannot go down with the site.
const FRAGILE_HOSTS = ["songchainn.xyz", "www.songchainn.xyz"];

function fragile(url: string): boolean {
  try {
    return FRAGILE_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

// Uploaded pictures that are wrong for their Hearth, keyed by the exact URL. SnapBack's
// Hearth (slug "fef") kept the picture of the FEF launch it came from; it shows the SNAPBACK
// hat artwork (snapback.thezao.com) instead. Only that one file is replaced, so any new
// upload shows as normal.
const REPLACED_PICTURES: Readonly<Record<string, string>> = {
  "https://jnlh9i8kujmkkgaw.public.blob.vercel-storage.com/empire-logos/182fc6bc-37c1-4fc2-9516-3d5d3882d9da.png":
    "/hearths/snapback.png",
};

// Only a web address or a path on this site counts; anything else (javascript:, data:,
// a typo) is ignored rather than put in an img src.
function usable(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.startsWith("https://") || s.startsWith("http://")) return s;
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  return null;
}

export function hearthLogo(h: { slug: string; metadata?: unknown }): string | null {
  const m = (h.metadata && typeof h.metadata === "object" ? h.metadata : {}) as Record<string, unknown>;
  const bundled = BUILT_IN_LOGOS[h.slug] ?? null;
  const picked = usable(m.image) ?? usable(m.logo_uri);
  if (picked && REPLACED_PICTURES[picked]) return REPLACED_PICTURES[picked];
  if (picked && bundled && fragile(picked)) return bundled;
  return picked ?? bundled;
}
