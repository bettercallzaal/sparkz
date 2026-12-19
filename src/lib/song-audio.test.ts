import assert from "node:assert/strict";
import { test } from "node:test";
import { heardStep, safeAudioUrl } from "@/lib/song-audio";

test("only SONGCHAINN's https R2 song files play on Sparkz", () => {
  const ok = "https://pub-dabb7edd1f1a4dbf82bbc290554e465b.r2.dev/7ROO7H%20BASED%20-%20ME.wav";
  assert.equal(safeAudioUrl(ok), ok);
  assert.equal(safeAudioUrl(ok.replace("https", "http")), null);
  assert.equal(safeAudioUrl("https://evil.example/pub-dabb7edd1f1a4dbf82bbc290554e465b.r2.dev/a.mp3"), null);
  assert.equal(safeAudioUrl('https://pub-dabb7edd1f1a4dbf82bbc290554e465b.r2.dev/a"onerror=x'), null);
  assert.equal(safeAudioUrl(42), null);
});

test("a file name with an apostrophe still plays on Sparkz, encoded", () => {
  const raw = "https://pub-dabb7edd1f1a4dbf82bbc290554e465b.r2.dev/7ROO7H%20BASED%20-%20EVE'S%20DAUGHTER.wav";
  assert.equal(safeAudioUrl(raw), "https://pub-dabb7edd1f1a4dbf82bbc290554e465b.r2.dev/7ROO7H%20BASED%20-%20EVE%27S%20DAUGHTER.wav");
  assert.equal(safeAudioUrl("https://pub-dabb7edd1f1a4dbf82bbc290554e465b.r2.dev/a'onerror='x\"y"), null);
});

test("seeking ahead is not heard time", () => {
  assert.equal(heardStep(10, 10.25), 0.25);
  assert.equal(heardStep(10, 40), 0);
  assert.equal(heardStep(10, 5), 0);
});
