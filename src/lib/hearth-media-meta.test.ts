import { test } from "node:test";
import assert from "node:assert/strict";
import { gateHearth } from "./hearth-gate";
import { allowedMediaUrl, metaButton, playIndex } from "./hearth-media-meta";

const metadata = {
  media: [
    { url: "https://open.spotify.com/track/abc", kind: "card", title: "Secret Song" },
    { url: "https://evil.example/x", kind: "card", title: "Bad" },
  ],
};

test("a visible Hearth with ?play=0 names the item", () => {
  const b = metaButton({ slug: "h", name: "H", metadata, play: 0 });
  assert.equal(b.buttonTitle, "Play Secret Song");
  assert.equal(b.launchPath, "/c/h?play=0");
});

test("?play=1 selects the non-allowlisted item and falls back to Open <name>", () => {
  const b = metaButton({ slug: "h", name: "H", metadata, play: 1 });
  assert.equal(b.buttonTitle, "Open H");
  assert.equal(b.launchPath, "/c/h");
  assert.ok(!b.buttonTitle.includes("Bad"));
});

test("no ?play keeps Open <name>", () => {
  const b = metaButton({ slug: "h", name: "H", metadata, play: null });
  assert.equal(b.buttonTitle, "Open H");
  assert.equal(b.launchPath, "/c/h");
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
  const b = metaButton({ slug: "h", name: "H", metadata, play: 5 });
  assert.equal(b.buttonTitle, "Open H");
  assert.equal(b.launchPath, "/c/h");
});

test("a non-allowlisted URL gets no href and no second embed", () => {
  assert.equal(allowedMediaUrl("https://evil.example/x"), null);
  assert.equal(allowedMediaUrl("http://open.spotify.com/track/abc"), null);
  assert.equal(allowedMediaUrl("javascript:alert(1)"), null);
  assert.equal(allowedMediaUrl("https://open.spotify.com.evil.example/x"), null);
  assert.equal(allowedMediaUrl(null), null);
  assert.equal(allowedMediaUrl("https://open.spotify.com/track/abc"), "https://open.spotify.com/track/abc");
});

const hearth = (metadata: unknown, owner_fid: number | null = 7) =>
  ({ metadata, owner_fid, owner_wallet: null }) as unknown as Parameters<typeof gateHearth>[0];
const none = new Set<string>();

test("the shared gate rejects pending and rejected Hearths for the metadata path too", () => {
  for (const review of ["pending", "rejected"]) {
    assert.equal(gateHearth(hearth({ review, media: metadata.media }), null, false, none).kind, "hidden", review);
  }
  assert.equal(gateHearth(hearth({ review: "pending" }), { fid: 7 } as never, false, none).kind, "ok");
  assert.equal(gateHearth(hearth({ review: "approved" }), null, false, none).kind, "ok");
});

test("the shared gate reports an owner the viewer blocked", () => {
  const g = gateHearth(hearth({}, 7), { fid: 7 } as never, false, new Set(["fid:7"]));
  assert.deepEqual(g, { kind: "blocked", owner: "fid:7" });
});
