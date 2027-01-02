import { test } from "node:test";
import assert from "node:assert/strict";
import { anyLogOn, LOG_LIMIT, logSong, parseLog, rawLog, saveLog } from "./song-log";

function store() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
const song = (at: number) => ({ id: "s", title: "Spark", artist: "IMan Afrikah", href: "/listen/iman-afrikah/spark", at });

test("nothing is kept until the person turns the log on, and nothing after they turn it off", () => {
  const s = store();
  logSong(s, "fid:1", song(1));
  assert.equal(rawLog(s, "fid:1"), null);
  assert.equal(anyLogOn(s), false);
  saveLog(s, "fid:1", { on: true, songs: [] });
  assert.equal(anyLogOn(s), true);
  logSong(s, "fid:1", song(2));
  logSong(s, "fid:1", song(3));
  saveLog(s, "fid:1", { ...parseLog(rawLog(s, "fid:1")), on: false });
  logSong(s, "fid:1", song(4));
  assert.deepEqual(parseLog(rawLog(s, "fid:1")).songs.map((x) => x.at), [3, 2]);
});

test("another account on the same browser has its own log", () => {
  const s = store();
  saveLog(s, "fid:1", { on: true, songs: [] });
  logSong(s, "fid:2", song(1));
  assert.equal(rawLog(s, "fid:2"), null);
  assert.deepEqual(parseLog(rawLog(s, "fid:1")).songs, []);
});

test("the oldest songs go past the limit, and a broken or unsafe entry is dropped", () => {
  const s = store();
  saveLog(s, "fid:1", { on: true, songs: Array.from({ length: LOG_LIMIT }, (_, i) => song(i)) });
  logSong(s, "fid:1", song(-1));
  const kept = parseLog(rawLog(s, "fid:1")).songs;
  assert.equal(kept.length, LOG_LIMIT);
  assert.equal(kept[0].at, -1);
  assert.deepEqual(parseLog("{nope"), { on: false, songs: [] });
  assert.deepEqual(parseLog(JSON.stringify({ on: true, songs: [null, { ...song(1), href: "javascript:x" }, { ...song(2), href: "//evil.example" }, song(3)] })).songs.map((x) => x.at), [3]);
});

test("a browser that refuses to save says so", () => {
  const s = { ...store(), setItem: () => { throw new Error("full"); } };
  assert.equal(saveLog(s, "fid:1", { on: true, songs: [] }), false);
});
