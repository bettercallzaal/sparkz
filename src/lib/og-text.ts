// The share-card route renders text taken from the query string (?title=, ?subtitle=) and
// from Hearth names and bios. Cap it so one long value cannot blow up the image render.
export const OG_TITLE_MAX = 80;
export const OG_SUBTITLE_MAX = 160;

export function capOgText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(clean);
  return chars.length <= max ? clean : `${chars.slice(0, max - 1).join("").trimEnd()}...`;
}
