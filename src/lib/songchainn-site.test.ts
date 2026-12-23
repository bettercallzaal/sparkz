import { test } from "node:test";
import assert from "node:assert/strict";
import { SONGCHAINN_SITE, songchainnLink } from "./songchainn-site";

test("a stored SONGCHAINN player opens at the address that works", () => {
  assert.equal(songchainnLink("https://www.songchainn.xyz/embed/santana/brick-by-brick"), `${SONGCHAINN_SITE}/embed/santana/brick-by-brick`);
});

test("any other songchainn.xyz page opens the same page on songchainn.com", () => {
  assert.equal(SONGCHAINN_SITE, "https://www.songchainn.com");
  assert.equal(songchainnLink("https://www.songchainn.xyz"), "https://www.songchainn.com");
  assert.equal(songchainnLink("https://songchainn.xyz/7roo7h/ounce"), "https://www.songchainn.com/7roo7h/ounce");
  assert.equal(songchainnLink("http://songchainn.xyz?x=1"), "https://www.songchainn.com?x=1");
});

test("links to anywhere else are left alone", () => {
  for (const u of ["https://songchainn.xyz.evil.example/embed/a/b", "https://songchainn.com/7roo7h", "https://notsongchainn.xyz/", "https://open.spotify.com/track/1"]) {
    assert.equal(songchainnLink(u), u);
  }
});
