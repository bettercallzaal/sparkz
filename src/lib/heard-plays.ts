// The stream count a listener sees after their own play counted. SONGCHAINN's feeds are read
// on the server and cached, so a page kept the old number after a counted play and it looked
// like the listen was lost (Zaal, 25 Dec 2026: "from 3 it stayed 3 after i listened"). Each
// counted play is remembered here as the number to show, not as an extra to add, so when the
// feed catches up the play is not shown twice. Kept until the page is reloaded.

const shown = new Map<string, number>();
const listeners = new Set<() => void>();

/** SONGCHAINN accepted a play of this song. `known` is the count the page had for it. */
export function playCounted(songId: string, known: number): void {
  shown.set(songId, shownPlays(songId, known) + 1);
  listeners.forEach((l) => l());
}

/** The count to show: the page's own, or the higher one after a play counted here. */
export function shownPlays(songId: string | undefined, known: number): number {
  return Math.max(known, (songId && shown.get(songId)) || 0);
}

export function onPlayCounted(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
