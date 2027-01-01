// ZABAL Gamez Season 1 (June to August 2026): the 15 people who entered, shown on the ZABAL
// Gamez Hearth (Zaal, 1 Jan 2027). Names and handles are from the public roster,
// github.com/ZAODEVZ/zabalgames data/points-roster.json; champions are from its
// data/season-1-results.json. Each person has one project, and a link only where a public
// one exists. Someone who asks to come off is removed by deleting their row.

export const ZABAL_GAMEZ_SLUG = "zabal-gamez";

export interface SeasonPerson {
  handle: string;
  name: string;
  project: string;
  href?: string;
  champion?: "Artist" | "Builder" | "Creator";
}

// Champions first, then everyone else by name.
export const SEASON_1_PEOPLE: readonly SeasonPerson[] = [
  { handle: "n3m", name: "LadyrynNemesis", project: "The Call Out", href: "https://www.songchainn.com/n3m3sis/the-call-out", champion: "Artist" },
  { handle: "ghostmintops", name: "Brandon", project: "Proof Drop", href: "https://zabalgamez.com/builds/proof-drop", champion: "Builder" },
  { handle: "uniquebeing404", name: "uniquebeing404", project: "ColorZAO", href: "https://colorzao.signalify.xyz", champion: "Creator" },
  { handle: "branth", name: "Branth", project: "WaveWarZ Bridge Portal", href: "https://wavewarz-bridge-portal.vercel.app/" },
  { handle: "breadcoop", name: "breadcoop", project: "Stacks", href: "https://bread.coop/stacks" },
  { handle: "dee-13", name: "dee-13", project: "Ledger", href: "https://online.fliphtml5.com/pjwlo/ledger/" },
  { handle: "gesd1", name: "Gesd01", project: "How Artists can Blend Different Music Genres" },
  { handle: "taydexfun", name: "Halit Tayyar", project: "TayDex", href: "https://taydex.fun/" },
  { handle: "imanafrikah", name: "IMan Afrikah", project: "ZABAL Artwork", href: "https://x.com/i/status/2080703830371566042" },
  { handle: "jdwalka", name: "JohnDaWalka", project: "Chroma Poker", href: "https://github.com/Chroma-Poker" },
  { handle: "kayonfire", name: "kayonfire", project: "NeonTetris", href: "https://farcaster.xyz/miniapps/r8cVGUy0kUXQ/neontetris" },
  { handle: "mettodo", name: "mettodo", project: "El Charro", href: "https://txirrin.lovable.app/" },
  { handle: "pascaline", name: "Pascaline", project: "ZAO Artist Value Ledger", href: "https://zao-artist-ledger.vercel.app/" },
  { handle: "presdency", name: "Presdency.eth", project: "HOOD" },
  { handle: "pyrofirezerox", name: "pyrofirezerox", project: "GundariuM", href: "https://gundarium.xyz/" },
];

/** The Season 1 people for a Hearth: only the ZABAL Gamez Hearth has any. */
export function seasonPeople(slug: string): readonly SeasonPerson[] {
  return slug === ZABAL_GAMEZ_SLUG ? SEASON_1_PEOPLE : [];
}
