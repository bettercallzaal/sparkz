// Keeping the music going on a weak line (Zaal, 31 Dec 2026: "Shit is pausing all the time",
// "Need u to auto pull next song"). Many songs are WAV files of 20 to 44 MB, so the next one
// has to be on its way before the current one ends.

/** Whether the next song may start downloading: this one is all here, or at least half heard. */
export function timeToLoadNext(time: number, duration: number, bufferedTo: number): boolean {
  if (!(duration > 0) || time < 3) return false;
  return bufferedTo >= duration - 1 || time >= duration / 2;
}

/** A song that has not moved, with nothing more arriving, for this long gets a new connection. */
export const RECONNECT_MS = 10_000;
export const RECONNECTS = 2;

/** Whether to ask for the song again from where it stopped. A slow line still bringing data is left alone. */
export function shouldReconnect(sinceMoved: number, sinceData: number, tries: number): boolean {
  return tries < RECONNECTS && sinceMoved >= RECONNECT_MS && sinceData >= RECONNECT_MS;
}

/** The end of what is downloaded around `time`, or 0. */
export function bufferedTo(b: { length: number; start(i: number): number; end(i: number): number }, time: number): number {
  for (let i = 0; i < b.length; i++) if (b.start(i) <= time + 0.5 && b.end(i) >= time) return b.end(i);
  return 0;
}
