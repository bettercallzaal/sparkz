import { test } from "node:test";
import assert from "node:assert/strict";
import { shareWith } from "./share";

const input = { title: "Sparkz", text: "Hello", url: "https://trysparkz.com/c/test" };
test("uses native share in the app", async () => {
  let path = "";
  const result = await shareWith(input, { native: true, nativeShare: async () => { path = "native"; }, webShare: async () => { path = "web"; }, copy: async () => { path = "copy"; } });
  assert.equal(result, "native"); assert.equal(path, "native");
});
test("uses navigator share on the web", async () => {
  let path = "";
  const result = await shareWith(input, { native: false, nativeShare: async () => {}, webShare: async () => { path = "web"; }, copy: async () => { path = "copy"; } });
  assert.equal(result, "web"); assert.equal(path, "web");
});
test("copies the link when share is unavailable", async () => {
  let copied = "";
  const result = await shareWith(input, { native: false, nativeShare: async () => {}, copy: async (url) => { copied = url; } });
  assert.equal(result, "copy"); assert.equal(copied, input.url);
});
