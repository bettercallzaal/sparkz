"use client";

import { useState } from "react";
import type { MediaSnapshot } from "@/lib/embeds/resolve";
import { PROVIDERS } from "@/lib/embeds/providers";
import { allowedMediaUrl } from "@/lib/hearth-media-meta";
import { songchainnLink } from "@/lib/songchainn-site";
import ShareButton from "./ShareButton";
import { OTHER_PLAYER_EVENT } from "./useSongAudio";

// One stored media snapshot (doc 2491). A player shows a facade first (cover, title, play
// button) and only loads the provider's iframe when tapped, so a page with several links
// stays fast and loads no third-party trackers until someone presses play. The iframe src is
// always the URL Sparkz built for an allowlisted host (lib/embeds/providers.ts), sandboxed.
// Anything else is a plain card linking out.

const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation";

// The link to open, share and show: allowlisted, with an old SONGCHAINN address made current.
function currentUrl(raw: string): string | null {
  const allowed = allowedMediaUrl(raw);
  return allowed && songchainnLink(allowed);
}

const isHttps = (u: string | null): u is string => typeof u === "string" && u.startsWith("https://");

// Under each item: "Open in <platform>" (for hosts whose frames block audio, like Farcaster
// on the web) and, when the page gives a share path, a cast with the Hearth link plus the
// raw media link, so every client shows both cards (doc 2491 PR 3).
function Footer({ media, sharePath, shareText }: { media: MediaSnapshot; sharePath?: string; shareText?: string }) {
  const name = PROVIDERS.find((p) => p.id === media.provider)?.name;
  // Only an allowlisted host is linked or put in the second embed; anything else is dropped.
  const safe = currentUrl(media.url);
  return (
    <div className="mt-1 flex items-center justify-between gap-3 px-1 text-xs text-muted">
      {safe ? (
        <a href={safe} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
          {name ? `Open in ${name}` : "Open link"}
        </a>
      ) : (
        <span />
      )}
      {sharePath ? <ShareButton path={sharePath} text={shareText ?? media.title ?? "Listen on Sparkz"} extraEmbed={safe ?? undefined} /> : null}
    </div>
  );
}

export default function MediaEmbed({
  media,
  autoPlay = false,
  sharePath,
  shareText,
}: {
  media: MediaSnapshot;
  /** Open the player straight away (a /c/<slug>?play=n link). */
  autoPlay?: boolean;
  sharePath?: string;
  shareText?: string;
}) {
  const [playing, setPlaying] = useState(autoPlay);
  const label = media.title ?? songchainnLink(media.url);
  const footer = <Footer media={media} sharePath={sharePath} shareText={shareText} />;

  if (media.kind === "player" && isHttps(media.embedUrl)) {
    if (playing) {
      return (
        <div>
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <iframe
            src={songchainnLink(media.embedUrl)}
            title={label}
            height={media.height ?? 200}
            className="block w-full"
            sandbox={SANDBOX}
            allow={media.allow ?? undefined}
            referrerPolicy={(media.referrerPolicy as React.HTMLAttributeReferrerPolicy | null) ?? "strict-origin-when-cross-origin"}
            allowFullScreen
          />
        </div>
        {footer}
        </div>
      );
    }
    return (
      <div>
      <button
        type="button"
        onClick={() => {
          window.dispatchEvent(new Event(OTHER_PLAYER_EVENT));
          setPlaying(true);
        }}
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
      {footer}
      </div>
    );
  }

  const cardHref = currentUrl(media.url);
  const Card = cardHref ? "a" : "div";
  return (
    <Card
      {...(cardHref ? { href: cardHref, target: "_blank", rel: "noopener noreferrer" } : {})}
      className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-accent"
    >
      {isHttps(media.image) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={media.image} alt="" className="h-14 w-14 flex-none rounded object-cover" loading="lazy" referrerPolicy="no-referrer" />
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {media.description ? <span className="block truncate text-sm text-muted">{media.description}</span> : null}
        {cardHref ? <span className="block truncate text-xs text-muted">{new URL(cardHref).hostname}</span> : null}
      </span>
    </Card>
  );
}
