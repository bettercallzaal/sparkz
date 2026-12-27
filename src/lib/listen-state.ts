// What Listen says when it has no songs to show (ORD-2570). Listen is a tab in the iPhone
// app now, so the page must never fall back to the Hearth list without a word about it.
// Pure, so the wording has a test.

/** "failed": the open Hearths or the song feed could not be read. "empty": both were read and there is no song from an open Hearth. */
export type NoSongs = "failed" | "empty";

/**
 * Why there are no songs, or null when there are some. artists is what
 * loadListenArtists returned: null when the feed could not be read, a list otherwise.
 */
export function whyNoSongs(artists: readonly unknown[] | null): NoSongs | null {
  if (artists === null) return "failed";
  return artists.length === 0 ? "empty" : null;
}

export const NO_SONGS_TEXT: Record<NoSongs, string> = {
  failed: "The songs did not load. Try again in a minute.",
  empty: "No songs to play here yet.",
};

/** Said in place of "No Hearths yet." when the Hearth list itself could not be read. */
export const LIST_FAILED_TEXT = "The list did not load. Try again in a minute.";
