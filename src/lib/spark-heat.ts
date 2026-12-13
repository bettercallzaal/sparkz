// How hot a song burns on Sparkz, from its sparks (its all-time streams on SONGCHAINN).
// Set on 14 Dec 2026 from the 305 songs there: the top tenth had 1,800 or more, the middle
// song about 770, and the quietest quarter about 100 or fewer.

export type SparkHeat = 0 | 1 | 2 | 3;

export function sparkHeat(sparks: number): SparkHeat {
  if (sparks >= 1800) return 3;
  if (sparks >= 1000) return 2;
  if (sparks >= 100) return 1;
  return 0;
}
