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

test("every spelling of the lapsed address moves to songchainn.com", () => {
  const page = `${SONGCHAINN_SITE}/n3m3sis?x=1#y`;
  for (const u of [
    "https://songchainn.xyz./n3m3sis?x=1#y", // a dot after the host
    "https://www.songchainn.xyz./n3m3sis?x=1#y",
    "https://music.songchainn.xyz/n3m3sis?x=1#y", // any other subdomain
    "https://a.b.songchainn.xyz/n3m3sis?x=1#y",
    "https://songchainn.xyz:443/n3m3sis?x=1#y", // a port
    "https://songchainn.xyz:8443/n3m3sis?x=1#y",
    "https://songch%61inn.xyz/n3m3sis?x=1#y", // encoded letters
    "https://SONGCHAINN.XYZ/n3m3sis?x=1#y",
    "https://user:pw@songchainn.xyz/n3m3sis?x=1#y",
  ]) {
    assert.equal(songchainnLink(u), page, u);
  }
});

test("text that is not a web link is left alone", () => {
  for (const u of ["", "songchainn.xyz", "/c/songchainn", "mailto:a@songchainn.xyz", "https://songchainn.xyz.evil.example./a"]) {
    assert.equal(songchainnLink(u), u);
  }
});
