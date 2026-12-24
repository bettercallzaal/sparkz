import { PLAYER_HOSTS } from "./providers";
import type { MediaSnapshot } from "./resolve";

// Reads the media snapshots stored on a Hearth (metadata.media, doc 2491 PR 2) back for the
// page. Every item is checked again here, so a hand-edited or old row can never put an
// iframe from a host off the allowlist on the page: a player whose embedUrl is not on one of
// the PLAYER_HOSTS is shown as a plain card instead.

const https = (v: unknown): v is string => typeof v === "string" && /^https:\/\/\S+$/.test(v);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const onAllowlist = (u: string) => PLAYER_HOSTS.some((h) => u === h || u.startsWith(`${h}/`));

export function readMedia(metadata: unknown): MediaSnapshot[] {
  const list = (metadata as { media?: unknown } | null)?.media;
  if (!Array.isArray(list)) return [];
  const out: MediaSnapshot[] = [];
  for (const raw of list.slice(0, 6)) {
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    if (!https(m.url)) continue;
    const player = m.kind === "player" && https(m.embedUrl) && onAllowlist(m.embedUrl);
    out.push({
      url: m.url,
      kind: player ? "player" : "card",
      provider: (text(m.provider) as MediaSnapshot["provider"]) ?? null,
      embedUrl: player ? (m.embedUrl as string) : null,
      title: text(m.title),
      author: text(m.author),
      image: https(m.image) ? m.image : null,
      description: text(m.description),
      height: player && typeof m.height === "number" && m.height > 40 && m.height < 1200 ? m.height : null,
      allow: player ? text(m.allow) : null,
      referrerPolicy: player && (m.referrerPolicy === "no-referrer" || m.referrerPolicy === "strict-origin-when-cross-origin") ? m.referrerPolicy : null,
    });
  }
  return out;
}
