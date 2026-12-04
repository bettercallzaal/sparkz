import { test } from "node:test";
import assert from "node:assert/strict";
import { readMedia } from "./stored";

const player = (embedUrl: string) => ({ url: "https://open.spotify.com/track/abc", kind: "player", provider: "spotify", embedUrl, title: "Song", height: 152, allow: "encrypted-media", referrerPolicy: "strict-origin-when-cross-origin" });

test("a player on an allowlisted host stays a player", () => {
  const [m] = readMedia({ media: [player("https://open.spotify.com/embed/track/abc")] });
  assert.equal(m.kind, "player");
  assert.equal(m.embedUrl, "https://open.spotify.com/embed/track/abc");
});

test("a stored player whose iframe host is off the allowlist is shown as a card, never an iframe", () => {
  for (const bad of ["https://evil.com/embed", "https://open.spotify.com.evil.com/embed", "javascript:alert(1)", "http://open.spotify.com/embed/x"]) {
    const [m] = readMedia({ media: [player(bad)] });
    assert.equal(m.kind, "card", bad);
    assert.equal(m.embedUrl, null, bad);
  }
});

test("bad rows are dropped, at most 6 are read, non-https images are cleared", () => {
  const rows = [null, "x", { url: "javascript:1" }, ...Array.from({ length: 8 }, (_, i) => ({ url: `https://site.example/${i}`, kind: "card", image: "http://x.example/a.png" }))];
  const out = readMedia({ media: rows });
  assert.ok(out.length <= 6);
  assert.ok(out.every((m) => m.url.startsWith("https://") && m.image === null));
});

test("no media is an empty list", () => {
  assert.deepEqual(readMedia({}), []);
  assert.deepEqual(readMedia(null), []);
});
