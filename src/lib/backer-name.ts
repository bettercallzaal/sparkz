import { maskBacker } from "./sanitize";

export const BACKER_NAMES_START = "2026-12-06T20:35:00Z";

export function backerName(
  boost: { backer_id: string; created_at: string },
  setting: boolean | null,
  username: string | null,
  featureStart: string,
  blocked: boolean,
): string | null {
  if (blocked) return null;
  if (setting === false) return "a supporter";
  if (username && (setting === true || Date.parse(boost.created_at) >= Date.parse(featureStart))) {
    return `@${username}`;
  }
  return maskBacker(boost.backer_id);
}
