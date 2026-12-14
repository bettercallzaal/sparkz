import { test } from "node:test";
import assert from "node:assert/strict";
import { searchListen } from "./listen-search";

const s = (id: string, title: string, artist: string) => ({ id, title, artist });

test("listen search: a song shown only in today's top 10 is found", () => {
  const top = [s("t1", "Midnight Run", "GUEST")];
  const artists = [{ name: "FAITH", songs: [s("f1", "No Seats", "FAITH")] }];
  assert.deepEqual(searchListen("midnight", top, artists).map((x) => x.id), ["t1"]);
});

test("listen search: a song in the top 10 and an artist row is listed once", () => {
  const shared = s("f1", "No Seats", "FAITH");
  const artists = [{ name: "FAITH", songs: [shared, s("f2", "Seats Taken", "FAITH")] }];
  assert.deepEqual(searchListen("seats", [shared], artists).map((x) => x.id), ["f1", "f2"]);
});

test("listen search: an artist row matches by the artist's name", () => {
  const artists = [{ name: "PRP", songs: [s("p1", "Glow", "Prp feat. FAITH")] }];
  assert.deepEqual(searchListen("prp", [], artists).map((x) => x.id), ["p1"]);
});

test("listen search: an empty term finds nothing", () => {
  assert.deepEqual(searchListen("", [s("t1", "Glow", "PRP")], []), []);
});
