import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bindLockScreen, lockScreenInfo } from "./lock-screen";

test("the lock screen names the song and artist and shows the cover", () => {
  assert.deepEqual(lockScreenInfo({ title: "SPARK", artist: "IMan Afrikah", artwork: "https://x.test/a.png" }), {
    title: "SPARK",
    artist: "IMan Afrikah",
    album: "Sparkz",
    artwork: [{ src: "https://x.test/a.png" }],
  });
  assert.deepEqual(lockScreenInfo({ title: "A", artist: "B", artwork: null }).artwork, []);
});

test("skip and play work from the lock screen, and the 10-second jumps are gone", () => {
  const set = new Map<string, (() => void) | null>();
  const session = {
    metadata: null,
    setActionHandler: (a: string, h: unknown) => {
      if (a === "seekbackward") throw new TypeError("not known here");
      set.set(a, h as (() => void) | null);
    },
  };
  const calls: string[] = [];
  const note = (name: string) => () => void calls.push(name);
  const unbind = bindLockScreen(session as unknown as MediaSession, {
    play: note("play"),
    pause: note("pause"),
    next: note("next"),
    previous: note("previous"),
  });
  for (const a of ["nexttrack", "previoustrack", "play", "pause"]) set.get(a)?.();
  assert.deepEqual(calls, ["next", "previous", "play", "pause"]);
  assert.equal(set.get("seekforward"), null);
  unbind();
  assert.ok([...set.values()].every((h) => h === null));
});

test("it runs beside the one player for the whole site", () => {
  const src = readFileSync(new URL("../app/_components/SongPlayer.tsx", import.meta.url), "utf8");
  assert.match(src, /<LockScreen \/>/);
});
