import { providerFor } from "@/lib/embeds/providers";
import { readMedia } from "@/lib/embeds/stored";

// ?play=n: the n-th "Listen and watch" item (0-based). Only a single value that is one digit
// from 0 to 5 counts; a repeated param, a non-number or a big number is ignored.
export function playIndex(v: string | string[] | undefined): number | null {
  return typeof v === "string" && /^[0-5]$/.test(v) ? Number(v) : null;
}

/** A media URL that may be linked or put in a cast: only a host on the embed allowlist (providers.ts). */
export function allowedMediaUrl(url: string | null | undefined): string | null {
  return typeof url === "string" && providerFor(url) ? url : null;
}

export interface MetaButton {
  buttonTitle: string;
  launchPath: string;
}

/**
 * The cast button for a Hearth page. `visible` must be the result of the page's own gate
 * (canViewHearth and not owner-blocked). When it is false nothing about the Hearth is
 * returned, so a hidden, pending, rejected or blocked Hearth gives no media title and no
 * Play button.
 */
export function metaButton(args: {
  visible: boolean;
  slug: string;
  name: string;
  metadata: unknown;
  play: number | null;
}): MetaButton | null {
  if (!args.visible) return null;
  const item = args.play !== null ? readMedia(args.metadata)[args.play] : undefined;
  return {
    buttonTitle: item ? `Play ${item.title ?? "on Sparkz"}`.slice(0, 32) : `Open ${args.name}`.slice(0, 32),
    launchPath: item ? `/c/${args.slug}?play=${args.play}` : `/c/${args.slug}`,
  };
}
