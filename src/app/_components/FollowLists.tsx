"use client";

import { useCallback, useEffect, useState } from "react";
import FollowButton from "@/app/_components/FollowButton";
import Flame from "./Flame";

// Friends (Zaal, 27 Dec 2026: "the friends thing" does not work). It listed every person as
// the words "Farcaster profile", had no way to find anyone, never changed after a follow,
// and showed a failed read as "No one yet". Now: names and faces, a search by username,
// a list that updates, and a failure that says so.
type Lists = { following: number[]; followers: number[]; friends: number[] };
type Person = { fid: number; username: string | null; display: string | null; pfp: string | null; bio: string | null };
type View = keyof Lists;

const VIEWS: { id: View; label: string; empty: string }[] = [
  { id: "friends", label: "Friends", empty: "When you follow someone and they follow you back, they show up here." },
  { id: "following", label: "You follow", empty: "You are not following anyone yet. Find someone by their username above." },
  { id: "followers", label: "Follow you", empty: "No one follows you on Sparkz yet." },
];
// The profile route allows 60 reads a minute for each visitor.
const PAGE = 12;

const seen = new Map<number, Person>();
async function readPerson(query: string): Promise<Person | null> {
  const r = await fetch(`/api/hypersnap/profile?${query}`);
  if (r.status === 429) throw new Error("Too many searches. Wait a minute and try again.");
  if (r.status >= 500) throw new Error("Farcaster did not answer. Try again.");
  const j = await r.json();
  if (!j?.ok || !j.data?.fid) return null;
  const p = j.data as Person;
  seen.set(p.fid, p);
  return p;
}

export default function FollowLists() {
  const [lists, setLists] = useState<Lists | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<View | null>(null);
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(() => {
    fetch("/api/follows", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!j?.ok) throw new Error();
        setLists(j.data as Lists);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const view = picked ?? VIEWS.find((v) => lists?.[v.id].length)?.id ?? "friends";
  const ids = lists?.[view] ?? [];

  return (
    <section aria-label="Friends">
      <h2>Friends</h2>
      <p className="set-lead">Follow people on Sparkz. When they follow you back, you are friends.</p>
      <FindPerson following={lists?.following ?? null} followers={lists?.followers ?? []} onChange={load} />

      {failed && (
        <div role="alert" className="set-note">
          <span className="flex-1">Your friends could not be loaded.</span>
          <button type="button" className="set-btn" onClick={load}>Try again</button>
        </div>
      )}
      {!lists && !failed && <p className="mt-6 text-muted" role="status">Loading your friends...</p>}

      {lists && (
        <>
          <div className="set-switch" role="group" aria-label="Which people to show">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-pressed={v.id === view} onClick={() => { setPicked(v.id); setShown(PAGE); }}>
                {v.label} <span>{lists[v.id].length}</span>
              </button>
            ))}
          </div>
          {ids.length === 0 ? (
            <p className="mt-5 text-muted">{VIEWS.find((v) => v.id === view)!.empty}</p>
          ) : (
            <ul className="set-people">
              {ids.slice(0, shown).map((fid) => (
                <PersonRow key={fid} fid={fid} following={lists.following.includes(fid)} followsYou={lists.followers.includes(fid)} onChange={load} />
              ))}
            </ul>
          )}
          {ids.length > shown && (
            <button type="button" className="set-btn mt-5" onClick={() => setShown(shown + PAGE)}>Show more</button>
          )}
        </>
      )}
    </section>
  );
}

function FindPerson({ following, followers, onChange }: { following: number[] | null; followers: number[]; onChange: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Person | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim().replace(/^@/, "");
    if (!clean || busy) return;
    setBusy(true);
    setNote(null);
    setFound(null);
    try {
      const p = await readPerson(`name=${encodeURIComponent(clean)}`);
      if (p) setFound(p);
      else setNote(`No one on Farcaster is called @${clean}. Check the spelling.`);
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : "Search did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5">
      <form onSubmit={find} className="flex gap-2">
        <label htmlFor="find-person" className="sr-only">Farcaster username</label>
        <input id="find-person" value={name} onChange={(e) => setName(e.target.value)} placeholder="@username on Farcaster" autoCapitalize="off" autoComplete="off" spellCheck={false} className="set-input min-w-0 flex-1" />
        <button type="submit" disabled={busy || !name.trim()} className="btn-spark set-main disabled:opacity-50">{busy ? "Looking..." : "Find"}</button>
      </form>
      <div aria-live="polite">
        {note && <p className="mt-3 text-red-400">{note}</p>}
        {found && following && (
          <ul className="set-people set-found">
            <PersonRow key={found.fid} fid={found.fid} following={following.includes(found.fid)} followsYou={followers.includes(found.fid)} onChange={onChange} />
          </ul>
        )}
      </div>
    </div>
  );
}

function PersonRow({ fid, following, followsYou, onChange }: { fid: number; following: boolean; followsYou: boolean; onChange: () => void }) {
  const [person, setPerson] = useState<Person | null>(seen.get(fid) ?? null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (seen.has(fid)) return;
    let alive = true;
    readPerson(`fid=${fid}`).then((p) => alive && p && setPerson(p)).catch(() => {});
    return () => { alive = false; };
  }, [fid]);
  const name = person?.display ?? person?.username ?? `Farcaster #${fid}`;
  const href = person?.username ? `https://farcaster.xyz/${person.username}` : `https://farcaster.xyz/~/profiles/${fid}`;
  return (
    <li>
      <a href={href} target="_blank" rel="noreferrer" className="set-person">
        {person?.pfp && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.pfp} alt="" onError={() => setBroken(true)} />
        ) : (
          <span className="set-nopic"><Flame className="h-8 w-8" /></span>
        )}
        <span className="min-w-0">
          <b>{name}</b>
          <small>{person?.username ? `@${person.username}` : "Farcaster"}{followsYou && following ? "" : followsYou ? ", follows you" : ""}</small>
        </span>
      </a>
      <FollowButton key={String(following)} fid={fid} initial={following} followsYou={followsYou} onChange={onChange} big />
    </li>
  );
}
