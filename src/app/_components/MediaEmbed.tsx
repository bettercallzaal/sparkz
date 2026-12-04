"use client";

import { useState } from "react";
import type { MediaSnapshot } from "@/lib/embeds/resolve";

// One stored media snapshot (doc 2491). A player shows a facade first (cover, title, play
// button) and only loads the provider's iframe when tapped, so a page with several links
// stays fast and loads no third-party trackers until someone presses play. The iframe src is
// always the URL Sparkz built for an allowlisted host (lib/embeds/providers.ts), sandboxed.
// Anything else is a plain card linking out.

const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation";

const isHttps = (u: string | null): u is string => typeof u === "string" && u.startsWith("https://");

export default function MediaEmbed({ media }: { media: MediaSnapshot }) {
  const [playing, setPlaying] = useState(false);
  const label = media.title ?? media.url;

  if (media.kind === "player" && isHttps(media.embedUrl)) {
    if (playing) {
      return (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <iframe
            src={media.embedUrl}
            title={label}
            height={media.height ?? 200}
            className="block w-full"
            sandbox={SANDBOX}
            allow={media.allow ?? undefined}
            referrerPolicy={(media.referrerPolicy as React.HTMLAttributeReferrerPolicy | null) ?? "strict-origin-when-cross-origin"}
            allowFullScreen
          />
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => setPlaying(true)}
        className="flex w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left hover:border-accent"
        aria-label={`Play ${label}`}
      >
        {isHttps(media.image) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={media.image} alt="" className="h-14 w-14 flex-none rounded object-cover" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <span className="flex h-14 w-14 flex-none items-center justify-center rounded bg-border text-xl" aria-hidden>
            ♪
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{label}</span>
          <span className="block truncate text-sm text-muted">{media.author ?? media.provider ?? ""}</span>
        </span>
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-accent text-black" aria-hidden>
          ▶
        </span>
      </button>
    );
  }

  return (
    <a
      href={media.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-accent"
    >
      {isHttps(media.image) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={media.image} alt="" className="h-14 w-14 flex-none rounded object-cover" loading="lazy" referrerPolicy="no-referrer" />
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {media.description ? <span className="block truncate text-sm text-muted">{media.description}</span> : null}
        <span className="block truncate text-xs text-muted">{new URL(media.url).hostname}</span>
      </span>
    </a>
  );
}
