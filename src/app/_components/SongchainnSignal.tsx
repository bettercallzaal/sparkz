import Flame from "./Flame";
import PulseInfo from "./PulseInfo";
import SongchainnSongs, { type SongRow } from "./SongchainnSongs";
import { formatCount, pulsesText, songEmbedUrl, type ScSignal } from "@/lib/songchainn-feed";

// The signal (IMan, 13 Dec 2026: "its the signal so it must do just that, show the signal of
// whats going on"): SONGCHAINN's top 10 for the day, each song playable and backable here,
// and the latest moments as sparks. The top 10 counts the seven days that ended at the last
// midnight, so it holds still all day and changes once a day. Moments never name who did
// something, only the song or the artist.

function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86_400)}d ago`;
}

// `openHearths` is the slugs of the Hearths this Torch lit that anyone can open. SONGCHAINN
// names a Hearth as soon as it asks for one, before it passes review; linking to it then sends
// a fan to a 404. So a song or a moment links to its Hearth only once the Hearth is open, and a
// song with no open Hearth links to the SONGCHAINN Hearth (IMan, 19 Dec 2026). A moment about a
// song opens that song on SONGCHAINN (IMan, 30 Dec 2026), in a new tab so music here plays on.
export default function SongchainnSignal({ signal, openHearths }: { signal: ScSignal; openHearths: ReadonlySet<string> }) {
  // Measured from when SONGCHAINN wrote the feed, so the page renders the same every time.
  const now = Date.parse(signal.updated_at);
  const hearthHref = (slug: string | null | undefined) => (slug && openHearths.has(slug) ? `/c/${slug}` : null);
  const top: SongRow[] = signal.top10.map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    artwork: s.artwork,
    embedUrl: songEmbedUrl(s),
    audioUrl: s.audio_url,
    plays: s.plays,
    playsLabel: formatCount(s.plays),
    pulsesLabel: s.pulses > 0 ? pulsesText(s.pulses) : null,
    rank: s.rank,
    weekLabel: formatCount(s.plays_week),
    hearthHref: hearthHref(s.hearth_slug),
  }));

  return (
    <section className="glass spark-glow mb-6 p-4" aria-labelledby="songchainn-signal">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="songchainn-signal" className="flex items-center gap-2 text-lg font-semibold">
          <Flame className="h-5 w-5 flame-live" /> The signal
        </h2>
        <p className="text-xs text-muted">
          {formatCount(signal.plays_week)} streams{signal.pulses_week > 0 ? <> and <PulseInfo>{pulsesText(signal.pulses_week)}</PulseInfo></> : null} this week · {formatCount(signal.plays_total)} all time
        </p>
      </div>

      {signal.live_battle ? (
        <p className="spark-row mt-3 flex items-center gap-2 rounded-lg border border-accent/50 bg-accent/10 px-3 py-2 text-sm">
          <span className="spark-dot" aria-hidden /> Live now: {signal.live_battle.a} vs {signal.live_battle.b}
        </p>
      ) : null}

      {top.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-sm font-medium">Burning hottest today</h3>
          <p className="mb-1 text-xs text-muted">The 10 songs with the most streams in the last seven days. A new list every midnight.</p>
          <SongchainnSongs songs={top} label="Burning hottest today" />
        </div>
      ) : null}

      {signal.moments.length > 0 ? (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-medium">Latest from the Torch</h3>
          <ul className="space-y-1.5">
            {signal.moments.slice(0, 8).map((m, i) => {
              const href = hearthHref(m.hearth_slug);
              return (
              <li key={`${m.at}-${i}`} className="flex items-center gap-2 text-sm" style={{ animationDelay: `${i * 90}ms` }}>
                <span className={`spark-dot ${i === 0 ? "" : "spark-dot-still"}`} aria-hidden />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere] sm:truncate">
                  {m.url ? (
                    <a href={m.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{m.text}</a>
                  ) : href ? (
                    <a href={href} className="hover:text-accent">{m.text}</a>
                  ) : (
                    m.text
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted">{ago(m.at, now)}</span>
              </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
