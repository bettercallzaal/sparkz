import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanImageUrls, descriptionWithImages, checkImagePick, MAX_BOUNTY_IMAGES, MAX_DESCRIPTION_CHARS } from "./bounty-images";

test("cleanImageUrls keeps https links, drops junk and duplicates, caps the count", () => {
  const urls = ["https://a.test/1.png", "http://a.test/2.png", "javascript:alert(1)", "https://a.test/1.png", "https://a.test/x y.png", " https://a.test/3.jpg "];
  assert.deepEqual(cleanImageUrls(urls), ["https://a.test/1.png", "https://a.test/3.jpg"]);
  const many = Array.from({ length: 20 }, (_, i) => `https://a.test/${i}.png`);
  assert.equal(cleanImageUrls(many).length, MAX_BOUNTY_IMAGES);
});

test("descriptionWithImages leaves the text alone with no images", () => {
  assert.equal(descriptionWithImages("  Make a remix of the track.  ", []), "Make a remix of the track.");
});

test("descriptionWithImages lists the images after the text", () => {
  assert.equal(
    descriptionWithImages("Make a remix.", ["https://a.test/1.png", "https://a.test/2.png"]),
    "Make a remix.\n\nImages:\nhttps://a.test/1.png\nhttps://a.test/2.png",
  );
});

test("descriptionWithImages refuses to go over the description cap", () => {
  assert.equal(descriptionWithImages("x".repeat(MAX_DESCRIPTION_CHARS - 5), ["https://a.test/1.png"]), null);
  assert.notEqual(descriptionWithImages("x".repeat(MAX_DESCRIPTION_CHARS), []), null);
});

test("checkImagePick enforces type, size and count", () => {
  const png = { type: "image/png", size: 1000 };
  assert.equal(checkImagePick([png], 0), null);
  assert.match(checkImagePick([{ type: "image/svg+xml", size: 10 }], 0) ?? "", /PNG, JPEG/);
  assert.match(checkImagePick([{ type: "image/png", size: 3 * 1024 * 1024 }], 0) ?? "", /2 MB/);
  assert.match(checkImagePick([png, png], MAX_BOUNTY_IMAGES - 1) ?? "", /up to/);
});
