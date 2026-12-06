import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedMediaUrl, hearthPath, isDotSlug, metaButton, playIndex } from "./hearth-media-meta";

const metadata = {
  media: [
    { url: "https://open.spotify.com/track/abc", kind: "card", title: "Secret Song" },
    { url: "https://evil.example/x", kind: "card", title: "Bad" },
  ],
};

test("?play=0 on an allowlisted item names it", () => {
  const b = metaButton({ slug: "h", name: "H", metadata, play: 0 });
  assert.equal(b.buttonTitle, "Play Secret Song");
  assert.equal(b.launchPath, "/c/h?play=0");
});

test("?play for a non-allowlisted or missing item falls back to Open <name>", () => {
  for (const play of [1, 5]) {
    const b = metaButton({ slug: "h", name: "H", metadata, play });
    assert.equal(b.buttonTitle, "Open H");
    assert.equal(b.launchPath, "/c/h");
    assert.ok(!b.buttonTitle.includes("Bad"));
  }
  assert.equal(metaButton({ slug: "h", name: "H", metadata, play: null }).buttonTitle, "Open H");
});

test("?play=7, ?play=abc and a repeated ?play are ignored", () => {
  for (const v of ["7", "abc", ["0", "1"], ["1"], "05", undefined]) assert.equal(playIndex(v), null);
  assert.equal(playIndex("3"), 3);
});

test("a non-allowlisted URL gets no href and no second embed", () => {
  for (const u of ["https://evil.example/x", "http://open.spotify.com/track/abc", "javascript:alert(1)", "https://open.spotify.com.evil.example/x", null]) {
    assert.equal(allowedMediaUrl(u), null, String(u));
  }
  assert.equal(allowedMediaUrl("https://open.spotify.com/track/abc"), "https://open.spotify.com/track/abc");
});

test("slugs are encoded in share and launch paths; dot slugs never make a path", () => {
  assert.equal(hearthPath("a b/c", 2), "/c/a%20b%2Fc?play=2");
  assert.equal(hearthPath("a?b#c"), "/c/a%3Fb%23c");
  assert.equal(hearthPath("."), null);
  assert.equal(hearthPath(".."), null);
  assert.ok(isDotSlug("..") && !isDotSlug("a.b"));
  assert.equal(metaButton({ slug: "a b/c", name: "N", metadata, play: 0 }).launchPath, "/c/a%20b%2Fc?play=0");
  assert.equal(metaButton({ slug: "..", name: "N", metadata: {}, play: null }).launchPath, "/");
});
