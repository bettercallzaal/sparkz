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
 * The cast button for a Hearth page, built from a Hearth that already passed the shared gate
 * (loadGated in hearth-gate.ts; the caller returns the bare title for everything else). The
 * Play title and launch URL are used only when the item exists and its URL is allowlisted;
 * otherwise the button is "Open <name>".
 */
export function metaButton(args: { slug: string; name: string; metadata: unknown; play: number | null }): MetaButton {
  const item = args.play !== null ? readMedia(args.metadata)[args.play] : undefined;
  if (item && allowedMediaUrl(item.url)) {
    return {
      buttonTitle: `Play ${item.title ?? "on Sparkz"}`.slice(0, 32),
      launchPath: `/c/${args.slug}?play=${args.play}`,
    };
  }
  return { buttonTitle: `Open ${args.name}`.slice(0, 32), launchPath: `/c/${args.slug}` };
}
