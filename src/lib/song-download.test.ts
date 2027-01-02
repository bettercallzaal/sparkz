import { test } from "node:test";
import assert from "node:assert/strict";
import { canDownload, downloadName } from "./song-download";

const song = (o: Partial<Parameters<typeof canDownload>[0]> = {}) => ({
  title: "Endless",
  artist: "IMan Afrikah",
  embedUrl: "https://www.songchainn.com/embed/iman-afrikah/endless",
  audioUrl: "https://pub-x.r2.dev/IMan%20Afrikah%20-%20Endless.wav",
  ...o,
});

test("IMan's own songs can be saved", () => {
  assert.equal(canDownload(song()), true);
  assert.equal(canDownload(song({ artist: "IMAN AFRIKAH " })), true);
});

test("a song with a guest waits for the guest", () => {
  assert.equal(canDownload(song({ artist: "IMAN AFRIKAH ft SANTANA" })), false);
  assert.equal(canDownload(song({ artist: "IMAN AFRIKAH x RVSSIAN" })), false);
  assert.equal(canDownload(song({ title: "WILD (FT RVSSIAN)" })), false);
  assert.equal(canDownload(song({ title: "JIGGY WITH ME (ft TRACEY LOVE)" })), false);
  assert.equal(canDownload(song({ audioUrl: "https://pub-x.r2.dev/IMAN%20AFRIKAH%20ft%20SANTANA%20-%20X.mp3" })), false);
});

test("a title that only contains the letters is not a guest", () => {
  assert.equal(canDownload(song({ title: "Left Lift Gift" })), true);
});

test("nobody else's songs can be saved, whatever the name says", () => {
  assert.equal(canDownload(song({ embedUrl: "https://www.songchainn.com/embed/n6a/flood", artist: "N6A" })), false);
  assert.equal(canDownload(song({ embedUrl: "https://www.songchainn.com/embed/n6a/flood" })), false);
  assert.equal(canDownload(song({ embedUrl: "https://www.songchainn.com/embed/constructor/x", artist: "x" })), false);
});

test("a song without a file here cannot be saved", () => {
  assert.equal(canDownload(song({ audioUrl: null })), false);
});

test("the file name is safe and keeps its kind", () => {
  assert.equal(downloadName(song()), "IMan Afrikah - Endless.wav");
  assert.equal(downloadName(song({ title: "4:20 / A?", audioUrl: "https://pub-x.r2.dev/a.MP3?x=1" })), "IMan Afrikah - 4 20 A.mp3");
  assert.equal(downloadName(song({ audioUrl: "https://pub-x.r2.dev/a" })), "IMan Afrikah - Endless.mp3");
});
