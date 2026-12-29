"use client";

import { hearthStatusLabel } from "@/lib/hearth-status";
import { useEffect, useState } from "react";
import Link from "next/link";
import Flame from "./Flame";
import { hearthLogo } from "@/lib/hearth-logo";
import { smallPicture } from "@/lib/small-picture";

interface Row {
  slug: string;
  name: string;
  status: string;
  review: string | null;
  image?: string | null;
  backers?: number;
}

// The signed-in creator's own Hearths on Me, as pictures. Pulls from
// /api/capsules/by-fid, which includes pending ones only for their owner.
export default function YourSparks({ fid }: { fid: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/capsules/by-fid?fid=${fid}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j.ok) setRows(j.data);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [fid]);

  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h2>Your Hearths</h2>
        {rows && rows.length > 0 && <Link href="/my-hearths" className="set-link">See all</Link>}
      </div>
      {failed && <p role="alert" className="mt-3 text-red-400">Your Hearths could not be loaded. Refresh to try again.</p>}
      {!rows && !failed && <p className="mt-3 text-muted" role="status">Loading your Hearths...</p>}
      {rows?.length === 0 && (
        <p className="set-lead">
          Nothing here yet. Hearths open by invitation during the beta.{" "}
          <Link href="/explore" className="set-link">Look around</Link>
        </p>
      )}
      {rows && rows.length > 0 && (
        <ul className="set-tiles">
          {rows.map((r) => (
            <li key={r.slug}>
              <Tile row={r} />
              <div className="flex items-start gap-2 pt-3">
                <Link href={`/c/${r.slug}`} className="min-w-0 flex-1">
                  <b className="set-tile-name">{r.name}</b>
                  <small>
                    {r.review === "pending" ? "Waiting for review" : typeof r.backers === "number" ? `${r.backers} ${r.backers === 1 ? "backer" : "backers"}` : hearthStatusLabel(r.status)}
                  </small>
                </Link>
                <Link href={`/c/${r.slug}/settings`} aria-label={`Settings for ${r.name}`} className="set-gear">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                    <path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
                  </svg>
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Tile({ row }: { row: Row }) {
  const src = smallPicture(hearthLogo({ slug: row.slug, metadata: { image: row.image } }));
  const [broken, setBroken] = useState(false);
  return (
    <Link href={`/c/${row.slug}`} className="set-tile" tabIndex={-1} aria-hidden>
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" onError={() => setBroken(true)} />
      ) : (
        <Flame className="flame-live h-2/5 w-2/5" />
      )}
    </Link>
  );
}
