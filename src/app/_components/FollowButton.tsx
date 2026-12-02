"use client";

import { useEffect, useState } from "react";
import { useViewer } from "@/lib/view-as";

export default function FollowButton({ fid }: { fid: number | null | undefined }) {
  const viewer = useViewer();
  const [following, setFollowing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!viewer.isAuthenticated || !viewer.fid || !fid || viewer.fid === fid) return;
    fetch(`/api/follows?fid=${fid}`, { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (j?.ok) setFollowing(Boolean(j.data.following));
    }).catch(() => {});
  }, [fid, viewer.fid, viewer.isAuthenticated]);
  if (!fid || !viewer.isAuthenticated || viewer.fid === fid) return null;
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/follows", {
        method: following ? "DELETE" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fid }),
      });
      const json = await response.json();
      if (json?.ok) setFollowing(!following);
    } finally { setBusy(false); }
  }
  return <button type="button" onClick={toggle} disabled={busy} className="min-h-9 rounded-full border border-border px-3 text-xs text-accent hover:border-accent disabled:opacity-50">
    {following === null ? "Follow" : following ? "Following" : "Follow"}
  </button>;
}
