import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedMediaUrl, metaButton, playIndex } from "./hearth-media-meta";

const metadata = {
  media: [
    { url: "https://open.spotify.com/track/abc", kind: "card", title: "Secret Song" },
    { url: "https://evil.example/x", kind: "card", title: "Bad" },
  ],
};

test("a hidden Hearth with ?play=0 gives no media title and no Play button", () => {
  assert.equal(metaButton({ visible: false, slug: "h", name: "H", metadata, play: 0 }), null);
});

test("a visible Hearth with ?play=0 names the item", () => {
  const b = metaButton({ visible: true, slug: "h", name: "H", metadata, play: 0 });
  assert.equal(b?.buttonTitle, "Play Secret Song");
  assert.equal(b?.launchPath, "/c/h?play=0");
});

test("no ?play keeps Open <name>", () => {
  const b = metaButton({ visible: true, slug: "h", name: "H", metadata, play: null });
  assert.equal(b?.buttonTitle, "Open H");
  assert.equal(b?.launchPath, "/c/h");
});

test("?play=7, ?play=abc and a repeated ?play are ignored", () => {
  assert.equal(playIndex("7"), null);
  assert.equal(playIndex("abc"), null);
  assert.equal(playIndex(["0", "1"]), null);
  assert.equal(playIndex(["1"]), null);
  assert.equal(playIndex("05"), null);
  assert.equal(playIndex(undefined), null);
  assert.equal(playIndex("3"), 3);
});

test("?play for an item that does not exist falls back to Open <name>", () => {
  const b = metaButton({ visible: true, slug: "h", name: "H", metadata, play: 5 });
  assert.equal(b?.buttonTitle, "Open H");
  assert.equal(b?.launchPath, "/c/h");
});

test("a non-allowlisted URL gets no href and no second embed", () => {
  assert.equal(allowedMediaUrl("https://evil.example/x"), null);
  assert.equal(allowedMediaUrl("http://open.spotify.com/track/abc"), null);
  assert.equal(allowedMediaUrl("javascript:alert(1)"), null);
  assert.equal(allowedMediaUrl("https://open.spotify.com.evil.example/x"), null);
  assert.equal(allowedMediaUrl(null), null);
  assert.equal(allowedMediaUrl("https://open.spotify.com/track/abc"), "https://open.spotify.com/track/abc");
});
