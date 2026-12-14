"use client";

import { useState } from "react";
import { nativeShare } from "@/lib/native";

// Share to Farcaster (FEF) + X. No SDK - Farcaster's compose intent and X's tweet
// intent are plain deeplinks. `path` is resolved to an absolute URL client-side so
// the shared link points at the live host (trysparkz.com in prod).
export default function ShareButton({
  path,
  text,
  channel,
  className = "",
  extraEmbed,
}: {
  path: string;
  text: string;
  channel?: string | null;
  className?: string;
  /** A second cast embed (an https link), e.g. the raw media URL next to the Hearth link. */
  extraEmbed?: string | null;
}) {
  const second = extraEmbed && extraEmbed.startsWith("https://") ? extraEmbed : null;
  const [open, setOpen] = useState(false);

  const url = () =>
    typeof window !== "undefined" ? `${window.location.origin}${path}` : path;

  const farcaster = async () => {
    const u = url();
    setOpen(false);
    // Inside a Farcaster Mini App, open the native composer (composeCast). Elsewhere,
    // Farcaster's compose link. It points at farcaster.xyz directly: warpcast.com now
    // answers with a 301 to farcaster.xyz, and on iPhone a universal link reached
    // through a redirect may open the web page instead of the Farcaster app.
    // farcaster.xyz's apple-app-site-association claims every path (checked 12 Nov 2026).
    try {
      const { sdk } = await import("@farcaster/miniapp-sdk");
      if (await sdk.isInMiniApp()) {
        await sdk.actions.composeCast({
          text,
          embeds: second ? [u, second] : [u],
          ...(channel ? { channelKey: channel } : {}),
        });
        return;
      }
    } catch {
      // SDK unavailable / not in a Mini App - use the deeplink below.
    }
    const compose =
      `https://farcaster.xyz/~/compose?text=${encodeURIComponent(text)}` +
      `&embeds[]=${encodeURIComponent(u)}` +
      (second ? `&embeds[]=${encodeURIComponent(second)}` : "") +
      (channel ? `&channelKey=${encodeURIComponent(channel)}` : "");
    window.open(compose, "_blank", "noopener,noreferrer");
  };

  const x = () => {
    const u = url();
    const tweet = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
      text,
    )}&url=${encodeURIComponent(u)}`;
    window.open(tweet, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
    } catch {
      /* clipboard may be blocked; ignore */
    }
    setOpen(false);
  };

  return (
    <div className={`relative ${className}`}>
      <button
        onClick={async () => {
          // In the iPhone app, the system share sheet (Messages, Farcaster, X, copy)
          // replaces this menu. On the web, or a build without the plugin, the menu opens.
          if (!open && (await nativeShare({ title: "Sparkz", text, url: url() }))) return;
          setOpen((v) => !v);
        }}
        className="min-h-11 rounded-md border border-border bg-card px-4 py-2 text-sm hover:border-accent active:bg-white/10 sm:min-h-0 sm:px-3 sm:py-1.5"
      >
        Share
      </button>
      {open && (
        <div className="absolute right-0 z-10 mt-2 w-44 overflow-hidden rounded-lg border border-border bg-card shadow-xl">
          <button
            onClick={farcaster}
            className="block min-h-11 w-full px-4 py-2.5 text-left text-sm hover:bg-white/5 active:bg-white/10 sm:min-h-0"
          >
            Cast to Farcaster
          </button>
          <button
            onClick={x}
            className="block min-h-11 w-full px-4 py-2.5 text-left text-sm hover:bg-white/5 active:bg-white/10 sm:min-h-0"
          >
            Post to X
          </button>
          <button
            onClick={copy}
            className="block min-h-11 w-full px-4 py-2.5 text-left text-sm hover:bg-white/5 active:bg-white/10 sm:min-h-0"
          >
            Copy link
          </button>
        </div>
      )}
    </div>
  );
}
