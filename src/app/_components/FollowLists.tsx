"use client";

import { useEffect, useState } from "react";
import FollowButton from "@/app/_components/FollowButton";

type Lists = { notFollowingBack: number[]; followBack: number[]; friends: number[] };
const blank: Lists = { notFollowingBack: [], followBack: [], friends: [] };

export default function FollowLists() {
  const [lists, setLists] = useState<Lists>(blank);
  useEffect(() => {
    fetch("/api/follows", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (j?.ok) setLists(j.data as Lists);
    }).catch(() => {});
  }, []);
  return <section className="glass mt-4 space-y-4 p-4" aria-label="Connected people">
    <h2 className="font-semibold">Following</h2>
    <PersonList title="You follow" ids={lists.notFollowingBack} empty="No one yet." />
    <PersonList title="Follow you" ids={lists.followBack} empty="No one yet." />
    <PersonList title="Friends · mutual follows" ids={lists.friends} empty="Mutual follows appear here." />
  </section>;
}

function PersonList({ title, ids, empty }: { title: string; ids: number[]; empty: string }) {
  return <div><h3 className="mb-1 text-sm text-muted">{title}</h3>{ids.length ? <ul className="space-y-2">{ids.map((fid) => <li key={fid} className="flex items-center justify-between text-sm"><a className="text-accent hover:underline" href={`https://farcaster.xyz/~/profiles/${fid}`}>Farcaster profile</a>{title === "Follow you" && <FollowButton fid={fid} />}</li>)}</ul> : <p className="text-xs text-muted">{empty}</p>}</div>;
}
