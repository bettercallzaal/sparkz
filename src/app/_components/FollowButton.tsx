"use client";

import { useEffect, useState } from "react";
import { useViewer } from "@/lib/view-as";
import { useToast } from "./toast";

// `initial` skips the read when the caller already knows (the Friends tab holds the whole
// list). `onChange` runs after the server has accepted the change. A refusal is said out
// loud: before this, a failed press looked exactly like nothing happening.
export default function FollowButton({
  fid,
  initial,
  onChange,
  big = false,
  followsYou = false,
}: {
  fid: number | null | undefined;
  initial?: boolean;
  onChange?: (following: boolean) => void;
  big?: boolean;
  followsYou?: boolean;
}) {
  const viewer = useViewer();
  const toast = useToast();
  const [changed, setChanged] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const known = initial !== undefined;
  const following = changed ?? initial ?? false;
  useEffect(() => {
    if (known || !viewer.fid || !fid || viewer.fid === fid) return;
    fetch(`/api/follows?fid=${fid}`, { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (j?.ok) setChanged(Boolean(j.data.following));
    }).catch(() => {});
  }, [fid, viewer.fid, known]);
  if (!fid || !viewer.fid || viewer.fid === fid) return null;
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/follows", {
        method: following ? "DELETE" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fid }),
      });
      const json = await response.json().catch(() => null);
      if (json?.ok) {
        setChanged(!following);
        onChange?.(!following);
      } else toast(json?.error ?? "That did not go through. Try again.", "error");
    } catch {
      toast("That did not go through. Try again.", "error");
    } finally { setBusy(false); }
  }
  return <button type="button" onClick={toggle} disabled={busy} aria-pressed={following} className={big
    ? `set-follow ${following ? "" : "btn-spark"}`
    : "min-h-9 rounded-full border border-border px-3 text-xs text-accent hover:border-accent disabled:opacity-50"}>
    {following ? "Following" : followsYou ? "Follow back" : "Follow"}
  </button>;
}
