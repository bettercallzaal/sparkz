"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useViewer } from "@/lib/view-as";
import { ownsHearth } from "@/lib/can-manage";

// Shows a subtle "you own this" chip when the signed-in person owns the Hearth (their FID
// matches owner_fid, or their wallet matches owner_wallet). Invisible to everyone else.
export default function OwnerBadge({ ownerFid, ownerWallet = null }: { ownerFid: number | null; ownerWallet?: string | null }) {
  const viewer = useViewer();
  // Rendered only on /c/[slug], so the slug comes from the route: the owner manages this Hearth
  // on its own settings page (/admin is a dead end for owners who are not admins).
  const { slug } = useParams<{ slug: string }>();
  if (!viewer.ready || !slug || !ownsHearth(viewer, ownerFid, ownerWallet)) return null;
  return (
    <Link
      href={`/c/${encodeURIComponent(slug)}/settings`}
      className="rounded-full border border-accent/50 bg-accent/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-accent hover:border-accent"
    >
      you own this - manage
    </Link>
  );
}
