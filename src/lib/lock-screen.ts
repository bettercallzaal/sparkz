// What a phone shows on its lock screen while Sparkz plays: the song, the artist, the cover,
// and skip (Zaal, 26 Dec 2026, on a picture of his lock screen that said "SONGCHAINN - Sparkz"
// with 10-second jumps: "Also this need skip" / "And the song ideally").

export interface LockScreenSong {
  title: string;
  artist: string;
  artwork: string | null;
}

export interface LockScreenControls {
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
}

type Session = Pick<MediaSession, "setActionHandler"> & { metadata: MediaMetadata | null };

/** The words and picture for a song. */
export function lockScreenInfo(song: LockScreenSong): MediaMetadataInit {
  return {
    title: song.title,
    artist: song.artist,
    album: "Sparkz",
    artwork: song.artwork ? [{ src: song.artwork }] : [],
  };
}

/**
 * Puts the buttons on the lock screen, and returns what takes them off again. The two seek
 * buttons are cleared because an iPhone shows them in place of skip when they are there.
 */
export function bindLockScreen(session: Session, controls: LockScreenControls): () => void {
  const handlers: [MediaSessionAction, (() => void) | null][] = [
    ["play", controls.play],
    ["pause", controls.pause],
    ["nexttrack", controls.next],
    ["previoustrack", controls.previous],
    ["seekforward", null],
    ["seekbackward", null],
  ];
  const set = (action: MediaSessionAction, handler: (() => void) | null) => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // A browser that does not know this button leaves it out.
    }
  };
  handlers.forEach(([action, handler]) => set(action, handler));
  return () => handlers.forEach(([action]) => set(action, null));
}
