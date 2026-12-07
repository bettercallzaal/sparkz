import { timingSafeEqual } from "node:crypto";

// Compare two secrets in constant time, so the time taken does not leak how much matched.
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
