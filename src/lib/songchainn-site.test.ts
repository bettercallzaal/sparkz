import { test } from "node:test";
import assert from "node:assert/strict";
import { SONGCHAINN_HEARTH, SONGCHAINN_SITE, songchainnLink } from "./songchainn-site";

test("a stored SONGCHAINN player opens at the address that works", () => {
  assert.equal(songchainnLink("https://www.songchainn.xyz/embed/santana/brick-by-brick"), `${SONGCHAINN_SITE}/embed/santana/brick-by-brick`);
});

test("any other songchainn.xyz page goes to the SONGCHAINN Hearth", () => {
  for (const u of ["https://www.songchainn.xyz", "https://songchainn.xyz/", "https://songchainn.xyz/7roo7h/ounce", "https://songchainn.xyz?x=1", "https://songchainn.xyz/embed/../admin"]) {
    assert.equal(songchainnLink(u), SONGCHAINN_HEARTH);
  }
});

test("links to anywhere else are left alone", () => {
  for (const u of ["https://songchainn.xyz.evil.example/embed/a/b", "https://notsongchainn.xyz/", "https://open.spotify.com/track/1"]) {
    assert.equal(songchainnLink(u), u);
  }
});
