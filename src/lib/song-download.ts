import type { SongRow } from "@/app/_components/SongchainnSongs";

// Saving a song to your own device (Zaal asked for it, 33508). A song is its artist's to give
// away, so only artists who said yes are here, and only songs that are theirs alone: one that
// names a guest waits for the guest's yes too. IMan said yes for his own, 2 Jan 2027.
// Key: the artist's slug on SONGCHAINN. Value: the name their own songs carry.
const SAID_YES: Readonly<Record<string, string>> = { "iman-afrikah": "iman afrikah" };

const GUEST = /(^|[^a-z])(ft|feat|featuring)([^a-z]|$)/i;

type Song = Pick<SongRow, "title" | "artist" | "embedUrl" | "audioUrl">;

/** Whether this song's file may be saved: its artist agreed, and nobody else is on it. */
export function canDownload(s: Song): boolean {
  if (!s.audioUrl) return false;
  const slug = /\/embed\/([a-z0-9][a-z0-9-]*)\/[a-z0-9][a-z0-9-]*$/.exec(s.embedUrl)?.[1];
  const name = slug && Object.hasOwn(SAID_YES, slug) ? SAID_YES[slug] : undefined;
  if (!name || s.artist.trim().toLowerCase() !== name) return false;
  return !GUEST.test(s.title) && !GUEST.test(s.audioUrl.replace(/%20/g, " "));
}

/** "IMan Afrikah - Endless.wav": a name every phone and computer accepts. */
export function downloadName(s: Song): string {
  const ext = /\.(wav|mp3|m4a|flac|ogg|aac)$/i.exec((s.audioUrl ?? "").split(/[?#]/)[0])?.[1].toLowerCase() ?? "mp3";
  const name = `${s.artist} - ${s.title}`
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${name}.${ext}`;
}

/** The whole file, telling `onPart` how much is here (0 to 1) when the size is known. */
export async function fetchSong(url: string, signal: AbortSignal, onPart: (part: number) => void): Promise<Blob> {
  // no-store: the player's own copy in the browser's cache can lack the header a page needs to read it.
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok || !res.body) throw new Error("no file");
  const size = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value as Uint8Array<ArrayBuffer>);
    got += value.length;
    if (size) onPart(Math.min(1, got / size));
  }
  if (size && got !== size) throw new Error("cut short");
  return new Blob(parts, { type: res.headers.get("content-type") ?? "audio/mpeg" });
}
