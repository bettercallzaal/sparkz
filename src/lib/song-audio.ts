import { SONGCHAINN_SITE } from "@/lib/songchainn-site";

// Song files Sparkz may play itself. SONGCHAINN keeps its audio on Cloudflare R2 public
// buckets (pub-<id>.r2.dev); anything else, or anything not https, is dropped and the song
// falls back to SONGCHAINN's own player.
const R2 = /^https:\/\/pub-[a-z0-9]{16,64}\.r2\.dev\/[^\s"'<>]+$/;

export function safeAudioUrl(u: unknown): string | null {
  if (typeof u !== "string" || u.length > 1000) return null;
  // SONGCHAINN names some files with an apostrophe ("EVE'S DAUGHTER.wav"). Encode it so the
  // file still plays here instead of falling back to SONGCHAINN's own player.
  const url = u.replace(/'/g, "%27");
  return R2.test(url) ? url : null;
}

/** SONGCHAINN's rule (feed.json report_plays): a play counts after 30 seconds heard. */
export const PLAY_COUNTS_AFTER_SECONDS = 30;
export const PLAY_REPORT_URL = `${SONGCHAINN_SITE}/feed/play`;

/** Seconds actually heard: only small forward steps count, so seeking ahead does not. */
export function heardStep(last: number, now: number): number {
  const d = now - last;
  return d > 0 && d < 2 ? d : 0;
}
