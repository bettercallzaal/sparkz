// The ZAO's Hearths and who owns them. Same rows as scripts/seed-zao-projects.mjs
// (Zaal, 30 Oct and 3 Nov 2026; owners 12 Nov 2026). The script runs from the Database
// workflow; this list runs from the admin button on Me (/api/admin/seed-zao), through
// the app's own server access, so Zaal can set Sparkz up by tapping. Keep the two in
// step until the script imports this file.
//
// ZAO CreatorZ (Zaal, 15:37 Sat 12 Dec 2026): the ZAO Builders Hearth (sparkz 596) is renamed
// ZAO CreatorZ and the ZAO DEVZ Hearth folds into it, so there is one Hearth, not two. It keeps
// the live slug zao-devz, its owner and its backers. The seed only inserts missing slugs, so the
// live row's name and bio change only through scripts/fold-zao-devz-into-creatorz.mjs.

const ZAAL_FID = 19640; // lib/admin-identities.ts ADMIN_FIDS
const IMAN_FID = 1057869; // lib/alpha-access.ts ALPHA_FIDS

export interface SeedHearth {
  slug: string;
  owner_fid: number;
  type: "creator" | "culture" | "oss";
  name: string;
  bio: string;
  status: "spark";
  economic_config: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export const ZAO_HEARTHS: SeedHearth[] = [
  {
    slug: "zao-devz",
    owner_fid: ZAAL_FID,
    type: "oss",
    name: "ZAO CreatorZ",
    bio: "The builders and creators of The ZAO. Open-source tools for artists and the people who make things with them: ZAO MixZ, the ZAO bots, ZAOresearch and more.",
    status: "spark",
    economic_config: { tokenization_rail: "clanker", graduated: false },
    metadata: { entry_point: "oss", zao: true },
  },
  {
    slug: "iman-afrikah",
    owner_fid: IMAN_FID,
    type: "creator",
    name: "IMan Afrikah",
    bio: "Zambian artist and DJ in The ZAO. WaveWarZ, SongChainn and ZAO Music. Back the music and the people who make it.",
    status: "spark",
    economic_config: { tokenization_rail: "clanker", launch_via: "empire-builder", graduated: false },
    metadata: { entry_point: "creator", zao: true },
  },
  {
    slug: "zabal",
    owner_fid: ZAAL_FID,
    type: "culture",
    name: "ZABAL",
    bio: "The ZAO's culture community. Boost ZABAL casts, climb the leaderboard, share the community pool.",
    status: "spark",
    economic_config: { tokenization_rail: "clanker", graduated: false },
    metadata: { entry_point: "culture", zao: true },
  },
  {
    slug: "coc-concertz",
    owner_fid: ZAAL_FID,
    type: "culture",
    name: "COC Concertz",
    bio: "The ZAO's concert series. Live shows and surprise sets. Back the next show before the lineup drops.",
    status: "spark",
    economic_config: { tokenization_rail: "clanker", launch_via: "empire-builder", graduated: false },
    metadata: { entry_point: "culture", zao: true },
  },
  {
    slug: "zao-festivals",
    owner_fid: ZAAL_FID,
    type: "culture",
    name: "ZAO Festivals",
    bio: "ZAOstock and every festival The ZAO throws, on site and online. Back the festival and the people who make it.",
    status: "spark",
    economic_config: { tokenization_rail: "clanker", launch_via: "empire-builder", graduated: false },
    metadata: { entry_point: "culture", zao: true },
  },
];

// The one live-row change the fold script makes: name and bio on slug zao-devz, and only
// while the row still has the old name, so a second run changes nothing.
export const CREATORZ_FOLD = {
  slug: "zao-devz",
  from_name: "ZAO DEVZ",
  name: "ZAO CreatorZ",
  bio: "The builders and creators of The ZAO. Open-source tools for artists and the people who make things with them: ZAO MixZ, the ZAO bots, ZAOresearch and more.",
} as const;

/**
 * A Hearth row with the name visitors should read. ZAO DEVZ is called ZAO CreatorZ now
 * (Zaal, 12 Dec 2026), but its live row can still hold the old name: until it is renamed, it is
 * shown with the new name and bio. Once the row has any other name, the row wins. Only for
 * showing a Hearth: the settings form and every write read the real row.
 */
export function currentHearth<T extends { slug: string; name: string }>(h: T): T {
  if (h.slug !== CREATORZ_FOLD.slug || h.name !== CREATORZ_FOLD.from_name) return h;
  return { ...h, name: CREATORZ_FOLD.name, ...("bio" in h && { bio: CREATORZ_FOLD.bio }) };
}

/** The name /zao shows for that Hearth: its row's, through currentHearth, or the new name. */
export function creatorzName(hearths: readonly { slug: string; name: string }[]): string {
  const row = hearths.find((h) => h.slug === CREATORZ_FOLD.slug);
  return row ? currentHearth(row).name : CREATORZ_FOLD.name;
}

// Live Hearths that had no owner on 12 Nov 2026 (read from /api/capsules). Filled only
// where owner_fid IS NULL; an existing owner is never changed.
export const OWNER_BACKFILL: { slug: string; owner_fid: number }[] = [
  { slug: "zabal", owner_fid: ZAAL_FID },
  { slug: "zabal-gamez", owner_fid: ZAAL_FID },
  { slug: "coc-concertz", owner_fid: ZAAL_FID },
  { slug: "sparkz", owner_fid: ZAAL_FID },
];
