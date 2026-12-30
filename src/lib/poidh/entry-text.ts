// Reads the plain text people write on poidh into the few things the Bounties tab shows
// first. Everything here is a best guess from free text: when a part is not there the
// answer is null or empty, and the full text is still on the page. Pure, so it is tested.

export type EntryText = { title: string; maker: string | null; ai: boolean; video: string | null; idea: string | null };

const VIDEO = /https:\/\/[^\s()<>"']+?\.(?:mp4|webm|mov)(?:\?[^\s()<>"']*)?(?=[\s(),.;]|$)/i;

export function readEntry(name: string, description: string): EntryText {
  const title = name.split(/\s+[—–-]\s+|:\s|\s+\(/)[0].trim() || name.trim() || "Untitled entry";
  const maker =
    /\bI am ([A-Z][\w.]*(?: [A-Z][\w.]*)?),/.exec(description)?.[1] ??
    /\bAI agent \(([A-Z][\w. ]{1,24}?)[,)]/.exec(description)?.[1] ??
    null;
  return {
    title,
    maker,
    ai: /\bAI (?:agent|edit)\b/i.test(`${name} ${description}`),
    video: VIDEO.exec(description)?.[0] ?? null,
    idea: /^\s*My idea[^:\n]*:\s*(\S.*)$/im.exec(description)?.[1].trim() ?? null,
  };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "Closes Monday, January 4, 10 PM Singapore, 9 AM Eastern" -> unix seconds. The year is
// not written, so it is the first such date after the bounty was made.
export function readClosing(description: string, createdAt: number): number | null {
  const m = /\bCloses\s+(?:[A-Z][a-z]+,?\s+)?([A-Z][a-z]{2,8})\.?\s+(\d{1,2})\b[^\n]*?(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s+Eastern/.exec(description);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
  const hour = (Number(m[3]) % 12) + (m[5] === "PM" ? 12 : 0);
  if (month < 0) return null;
  const first = new Date(createdAt * 1000).getUTCFullYear();
  for (const year of [first, first + 1]) {
    const utc = Date.UTC(year, month, Number(m[2]), hour, Number(m[4] ?? 0));
    // How far New York is behind UTC on that day (4 or 5 hours).
    const there = new Date(new Date(utc).toLocaleString("en-US", { timeZone: "America/New_York", hourCycle: "h23" }) + " UTC").getTime();
    const at = Math.floor((utc + (utc - there)) / 1000);
    if (at >= createdAt) return at;
  }
  return null;
}

export function timeLeft(closesAt: number, now: number): string | null {
  const s = closesAt - now;
  if (s <= 0) return null;
  const days = Math.floor(s / 86400);
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"} left`;
  const hours = Math.floor(s / 3600);
  return hours >= 1 ? `${hours} hour${hours === 1 ? "" : "s"} left` : "Under an hour left";
}

export function readRules(description: string): string[] {
  return description.split("\n").flatMap((l) => /^\s*\d{1,2}[.)]\s+(\S.*)$/.exec(l)?.[1].trim() ?? []);
}
