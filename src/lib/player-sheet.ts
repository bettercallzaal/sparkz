// The full player's rules (SongSheet.tsx), kept apart so they can be tested.

/** A drag past this share of the sheet's height closes it. */
export const CLOSE_SHARE = 0.22;
/** A quick flick down closes it too, in pixels per millisecond. */
export const CLOSE_SPEED = 0.55;
/** A flick has to travel at least this far, so a shaky tap never closes the player. */
export const FLICK_MIN_PX = 24;

/** Whether letting go of the sheet here closes it. `dy`: how far down it was dragged. */
export function closesSheet(dy: number, ms: number, height: number): boolean {
  if (dy <= 0 || height <= 0) return false;
  if (dy >= height * CLOSE_SHARE) return true;
  return dy >= FLICK_MIN_PX && dy / Math.max(ms, 1) >= CLOSE_SPEED;
}

/** How far the song has played, 0 to 100. 0 while its length is not known yet. */
export function playedPercent(time: number, duration: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(100, Math.max(0, (time / duration) * 100));
}
