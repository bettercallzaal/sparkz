"use client";

import { useState, useSyncExternalStore } from "react";
import { useViewer } from "@/lib/view-as";
import { canManageHearth } from "@/lib/can-manage";
import CopyButton from "./CopyButton";
import ShareButton from "./ShareButton";

// "How it looks when shared": the card a Hearth's link makes in a cast or a post
// (/api/og, the same image the Hearth page sets as its og:image), the link with a copy
// button, and the Share button (Farcaster composer with the Hearth's channel, or X).
// Owner or admin, on the Manage page.
const noopSubscribe = () => () => {};

export default function SharePreview({
  slug,
  name,
  ownerFid,
  ownerWallet = null,
  channel,
}: {
  slug: string;
  name: string;
  ownerFid: number | null;
  ownerWallet?: string | null;
  channel: string | null;
}) {
  const viewer = useViewer();
  const [card, setCard] = useState<"loading" | "shown" | "failed">("loading");
  // The full link needs the browser's origin; the server render uses "" (no mismatch).
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  const canSee = canManageHearth(viewer, ownerFid, ownerWallet);
  if (!canSee) return null;

  const path = `/c/${slug}`;
  const link = `${origin}${path}`;

  return (
    <section className="glass mt-8 p-4">
      <h2 className="text-base font-semibold">How it looks when shared</h2>
      <p className="mt-1 text-sm text-muted">The card people see when this Hearth&apos;s link is cast or posted.</p>
      {/* The card is drawn by the server and can take a few seconds, or fail. Say which. */}
      <div className="relative mt-3 aspect-[1200/630] w-full overflow-hidden rounded-lg border border-border">
        {card !== "shown" && (
          <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center text-muted">
            {card === "failed" ? "The card could not be loaded. Your link still works. Refresh to try again." : "Drawing your card..."}
          </p>
        )}
        {card !== "failed" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={(el) => { if (el?.complete && el.naturalWidth && card === "loading") setCard("shown"); }}
            src={`/api/og?slug=${encodeURIComponent(slug)}`}
            alt={card === "shown" ? `Share card for ${name}` : ""}
            onLoad={() => setCard("shown")}
            onError={() => setCard("failed")}
            className="relative h-full w-full object-cover"
          />
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border px-3 py-2 text-xs text-muted">
          {link}
        </code>
        <CopyButton value={link} label="Link copied" />
      </div>
      <div className="mt-3">
        <ShareButton path={path} text={`Backing ${name} on Sparkz.`} channel={channel} />
      </div>
    </section>
  );
}
