import type { SongRow } from "@/app/_components/SongchainnSongs";

// The Random button on Listen (Zaal, 1 Jan 2027: "can u add a random button for the listen
// page"). Every song Sparkz can play itself, once each, in a random order: the first one is
// played and the rest follow it. The song that is on now never comes first, so each press
// brings a different one. Songs only SONGCHAINN's own player can play are left out, because
// nothing could follow them.
export function randomSongs(songs: SongRow[], nowId: string | null | undefined, random: () => number = Math.random): SongRow[] {
  const byId = new Map<string, SongRow>();
  for (const s of songs) if (s.audioUrl && !byId.has(s.id)) byId.set(s.id, s);
  const order = [...byId.values()];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.length > 1 && order[0].id === nowId) order.push(order.shift() as SongRow);
  return order;
}
