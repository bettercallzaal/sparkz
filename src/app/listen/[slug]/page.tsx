import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PlaylistView, { SongsUnread } from "@/app/_components/PlaylistView";
import { loadSongs } from "@/lib/listen";
import { viewerHidden } from "@/lib/listen-viewer";
import { canonicalOrigin } from "@/lib/origin";
import { findPlaylist } from "@/lib/playlists";

// A playlist (lib/playlists.ts): press Play and only its songs run, until somebody stops them.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const list = findPlaylist((await params).slug);
  if (!list) return { title: "Listen on Sparkz" };
  const title = `${list.title} playlist on Sparkz`;
  const image = `${canonicalOrigin()}/api/og?title=${encodeURIComponent(`${list.title} playlist`)}&subtitle=${encodeURIComponent(list.note)}`;
  return {
    title,
    description: list.note,
    openGraph: { title, description: list.note, images: [{ url: image, width: 1200, height: 800 }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default async function PlaylistPage({ params }: Props) {
  const list = findPlaylist((await params).slug);
  if (!list) notFound();
  const songs = await loadSongs(list.songs, await viewerHidden());
  if (!songs || songs.length === 0) return <SongsUnread />;
  return <PlaylistView title={list.title} note={list.note} path={`/listen/${list.slug}`} songs={songs} />;
}
