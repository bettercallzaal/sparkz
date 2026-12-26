"use client";

import { createContext, useContext } from "react";
import LockScreen from "./LockScreen";
import { usePlayQueue } from "./usePlayQueue";

// One player for the whole site. It lives above the pages, so the music carries on while
// somebody moves around Sparkz, and stops only when they stop it (SongBar.tsx).

const SongPlayerContext = createContext<ReturnType<typeof usePlayQueue> | null>(null);

export function useSongPlayer() {
  const p = useContext(SongPlayerContext);
  if (!p) throw new Error("useSongPlayer needs SongPlayerProvider");
  return p;
}

export default function SongPlayerProvider({ children }: { children: React.ReactNode }) {
  return (
    <SongPlayerContext value={usePlayQueue()}>
      {children}
      <LockScreen />
    </SongPlayerContext>
  );
}
