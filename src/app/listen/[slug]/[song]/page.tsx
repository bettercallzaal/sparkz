import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PlaylistView, { SongsUnread } from "@/app/_components/PlaylistView";
import { loadSongs } from "@/lib/listen";
import { viewerHidden } from "@/lib/listen-viewer";

// One song on its own address, /listen/<artist>/<song>, so a link opens that song and not the
// artist's whole page (Zaal, 31 Dec 2026: "All links are go to Iman. Can we fix that").
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; song: string }> };

const read = async (params: Props["params"]) => {
  const { slug, song } = await params;
  return loadSongs([{ artist: slug, song }], await viewerHidden());
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = (await read(params))?.[0];
  if (!s) return { title: "Listen on Sparkz" };
  const title = `${s.title} by ${s.artist}`;
  const description = `Play ${s.title} on Sparkz.`;
  const images = s.artwork ? [s.artwork] : undefined;
  return {
    title: `${title} on Sparkz`,
    description,
    openGraph: { title, description, images },
    twitter: { card: images ? "summary_large_image" : "summary", images },
  };
}

export default async function SongPage({ params }: Props) {
  const songs = await read(params);
  if (!songs) return <SongsUnread />;
  if (songs.length === 0) notFound();
  return <PlaylistView single title={songs[0].title} path={songs[0].path} songs={songs} />;
}
