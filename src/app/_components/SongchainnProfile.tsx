import SongchainnSongs, { type SongRow } from "./SongchainnSongs";
import Flame from "./Flame";
import PulseInfo from "./PulseInfo";
import SparkCount from "./SparkCount";
import { formatCount, pulsesText, songEmbedUrl, type ScArtist, type ScSong } from "@/lib/songchainn-feed";
import { SONGCHAINN_SITE } from "@/lib/songchainn-site";

// A SONGCHAINN artist's Hearth looks like their SONGCHAINN profile (IMan, 13 Dec 2026: "it
// must match their songchainn profiles, and their catalogs"): their cover, picture, bio and
// verified mark, their streams, and every song, playable here, most streamed first. Read live
// from SONGCHAINN's feed (lib/songchainn-feed.ts), so a new song or picture there shows here
// within minutes with nobody copying anything.

export function toSongRows(songs: readonly ScSong[]): SongRow[] {
  return songs.map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    artwork: s.artwork,
    embedUrl: songEmbedUrl(s),
    audioUrl: s.audio_url,
    plays: s.plays,
    playsLabel: formatCount(s.plays),
    pulsesLabel: s.pulses > 0 ? pulsesText(s.pulses) : null,
  }));
}

export default function SongchainnProfile({
  artist,
  songs,
  glowing,
}: {
  artist: ScArtist;
  songs: readonly ScSong[];
  /** A song of theirs is in SONGCHAINN's top 10 today. */
  glowing: boolean;
}) {
  const rows = toSongRows([...songs].sort((a, b) => b.plays - a.plays));
  const pulses = songs.reduce((sum, s) => sum + s.pulses, 0);
  return (
    <section className={`glass mb-8 overflow-hidden ${glowing ? "spark-glow" : ""}`} aria-labelledby="songchainn-profile">
      {artist.cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={artist.cover} alt="" className="h-auto max-h-80 w-full bg-black object-contain sm:max-h-[28rem]" />
      ) : null}
      <div className="p-4">
        <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
          {artist.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={artist.image} alt={artist.name} className={`h-14 w-14 shrink-0 rounded-full object-cover object-top ${artist.cover ? "-mt-10 border-2 border-background" : ""}`} />
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 id="songchainn-profile" className="flex items-center gap-1.5 text-lg font-semibold">
              <span className="min-w-0 [overflow-wrap:anywhere]">{artist.name}</span>
              {artist.verified ? (
                <svg width="16" height="16" viewBox="0 0 24 24" className="shrink-0 text-accent" aria-label="Verified on SONGCHAINN" role="img">
                  <path fill="currentColor" d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6 1.2-3-1.2-3 2.8-1.6.9-3.1 3.2.3z" />
                  <path fill="none" stroke="#000" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M8.5 12.2l2.3 2.3 4.7-4.8" />
                </svg>
              ) : null}
            </h2>
            <SparkCount n={artist.plays} className="text-base" />
            <p className="text-xs text-muted">
              {artist.songs} {artist.songs === 1 ? "song" : "songs"} · {formatCount(artist.supporters)} {artist.supporters === 1 ? "backer" : "backers"}
              {pulses > 0 ? <> · <PulseInfo>{pulsesText(pulses)}</PulseInfo></> : null}
            </p>
          </div>
          <a
            href={`${SONGCHAINN_SITE}/${artist.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 w-full shrink-0 items-center justify-center rounded-md border border-border px-3 py-1.5 text-sm text-muted sm:min-h-0 sm:w-auto sm:text-xs hover:border-accent hover:text-foreground"
          >
            On SONGCHAINN -&gt;
          </a>
        </div>
        {glowing ? (
          <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-accent">
            <Flame className="h-4 w-4 flame-live" /> Glowing in today&apos;s signal
          </p>
        ) : null}
        {artist.bio ? <p className="mt-3 whitespace-pre-line text-sm text-muted">{artist.bio}</p> : null}
        {rows.length > 0 ? (
          <div className="mt-4">
            <h3 className="mb-1 text-sm font-medium">Songs</h3>
            <p className="mb-2 text-xs text-muted">Tap a cover to play. Back a song and it counts on SONGCHAINN too.</p>
            <SongchainnSongs songs={rows} label={`Songs by ${artist.name}`} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
