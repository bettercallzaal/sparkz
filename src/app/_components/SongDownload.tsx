"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { isNativeAndroid, isNativeIos } from "@/lib/native";
import { canDownload, downloadName, fetchSong } from "@/lib/song-download";
import type { SongRow } from "./SongchainnSongs";
import SongIcon from "./SongIcons";

// Save the song that is on to this device. It shows only on songs whose artist agreed
// (lib/song-download.ts), and not inside the phone apps, where a page cannot save a file.
// The file goes straight from SONGCHAINN's storage to the listener.

const never = () => () => {};
const onTheWeb = () => !isNativeIos() && !isNativeAndroid();

export default function SongDownload({ song }: { song: SongRow }) {
  const web = useSyncExternalStore(never, onTheWeb, () => false);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [percent, setPercent] = useState(0);
  const stop = useRef<AbortController | null>(null);
  if (!web || !song.audioUrl || !canDownload(song)) return null;

  const save = async () => {
    if (stop.current) return stop.current.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    setPercent(0);
    setState("busy");
    try {
      const file = await fetchSong(song.audioUrl!, ctl.signal, (p) => setPercent(Math.floor(p * 100)));
      const href = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = href;
      a.download = downloadName(song);
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 60_000);
      setState("done");
    } catch {
      setState(ctl.signal.aborted ? "idle" : "error");
    } finally {
      stop.current = null;
    }
  };

  const busy = state === "busy";
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={() => void save()}
        aria-label={busy ? `Stop downloading ${song.title}` : `Download ${song.title}`}
        className="song-btn"
      >
        {busy ? <span className="text-xs font-medium tabular-nums">{percent}%</span> : <SongIcon name={state === "done" ? "check" : "download"} size={22} />}
      </button>
      <span role="status" className={state === "error" ? "text-xs text-muted" : "sr-only"}>
        {state === "error" ? "Try again" : state === "done" ? "Downloaded" : busy ? "Downloading" : ""}
      </span>
    </div>
  );
}
