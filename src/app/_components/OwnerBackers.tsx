"use client";

import { useEffect, useState } from "react";
import { useViewer } from "@/lib/view-as";
import { canManageHearth } from "@/lib/can-manage";

interface Data {
  stats: { backers: number; boosts: number; lastWeek: number };
  backers: { id: string; who: string; kind: string; at: string }[];
  capped: boolean;
}

// Backers on a Hearth's Manage page: totals and the newest 50 backers. Owner or admin
// (the route checks the same with requireHearthOwner).
export default function OwnerBackers({
  hearthId,
  ownerFid,
  ownerWallet = null,
}: {
  hearthId: string;
  ownerFid: number | null;
  ownerWallet?: string | null;
}) {
  const viewer = useViewer();
  const canSee = canManageHearth(viewer, ownerFid, ownerWallet);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!canSee) return;
    let alive = true;
    fetch(`/api/capsules/backers-owner?hearth_id=${encodeURIComponent(hearthId)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j.ok) setData(j.data as Data);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [canSee, hearthId]);

  if (!canSee) return null;
  if (!data) {
    return (
      <section>
        <h2>Backers</h2>
        <p role="status">{failed ? "Backers could not be loaded. Refresh to try again." : "Loading backers..."}</p>
      </section>
    );
  }
  const { stats } = data;
  const cell = "rounded-lg border border-border p-3 text-center";

  return (
    <section className="glass mt-8 p-4">
      <h2 className="text-base font-semibold">Backers</h2>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className={cell}>
          <div className="stat-num text-4xl font-bold text-accent">{stats.backers}{data.capped ? "+" : ""}</div>
          <div className="text-xs text-muted">{stats.backers === 1 ? "backer" : "backers"}</div>
        </div>
        <div className={cell}>
          <div className="stat-num text-4xl font-bold text-accent">{stats.boosts}</div>
          <div className="text-xs text-muted">{stats.boosts === 1 ? "boost" : "boosts"}</div>
        </div>
        <div className={cell}>
          <div className="stat-num text-4xl font-bold text-accent">{stats.lastWeek}</div>
          <div className="text-xs text-muted">last 7 days</div>
        </div>
      </div>
      {data.backers.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No backers yet. Share the Hearth to get the first.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border text-sm">
          {data.backers.map((b) => (
            <li key={b.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
              <span className="min-w-0 truncate">{b.who}</span>
              <span className="shrink-0 text-xs text-muted">
                {b.kind} - {new Date(b.at).toLocaleDateString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
