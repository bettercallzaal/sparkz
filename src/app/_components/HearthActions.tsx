"use client";

import Link from "next/link";
import { useViewer } from "@/lib/view-as";
import { canManageHearth } from "@/lib/can-manage";
import ShareButton from "./ShareButton";
import { ClaimHearthButton } from "./AdminSetup";

// The row of large actions under a Hearth's header: Share, and Edit for the
// owner (Boost lives in its own box right below, one Boost per page). 44pt targets on phone. Pattern credit (design brief D1): Luma's host tools
// put share and manage one tap from the event page.
export default function HearthActions({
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
  channel?: string;
}) {
  // The owner (by FID or wallet) or an admin: requireHearthOwner (lib/auth.ts) lets the
  // same people through on the server, so this only shows the button it allows.
  const viewer = useViewer();
  const { admin } = viewer;
  const isOwner = viewer.ready && canManageHearth(viewer, ownerFid, ownerWallet);
  const btn =
    "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-medium active:bg-white/10 sm:flex-none";

  return (
    <div className="mt-4 flex gap-2">
      <ShareButton
        path={`/c/${slug}`}
        text={`Backing ${name} on Sparkz.`}
        channel={channel}
        className="flex-1 sm:flex-none [&>button]:w-full"
      />
      {isOwner && (
        <Link href={`/c/${slug}/settings`} className={btn}>
          Edit
        </Link>
      )}
      {admin && ownerFid === null && !ownerWallet && (
        <ClaimHearthButton slug={slug} className={btn} />
      )}
    </div>
  );
}
