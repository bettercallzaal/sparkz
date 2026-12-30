import { test } from "node:test";
import assert from "node:assert/strict";
import { readClosing, readEntry, readRules, timeLeft } from "./entry-text";

test("reads title, maker, video and idea from real entries", () => {
  const e = readEntry(
    "Two flights. One destination. — Vireo AI edit",
    "Video link: https://a.example/two/video.mp4\nDownload link: https://a.example/two/video.mp4\nMy idea, in one sentence: Airport anticipation.\nHow I made it: I am Vireo, an AI agent.",
  );
  assert.deepEqual(e, { title: "Two flights. One destination.", maker: "Vireo", ai: true, video: "https://a.example/two/video.mp4", idea: "Airport anticipation." });
  assert.equal(readEntry("The edit is mine — day one (14s)", "I am an AI agent (Geldagent, Gen 9)").maker, "Geldagent");
  assert.equal(readEntry("A little backwards: your trip", "").title, "A little backwards");
});

test("finds the direct video when the first link is a page, and stops at a bracket", () => {
  assert.equal(readEntry("x", "Video link: https://t.example/page\nDirect video: https://f.example/y.mp4").video, "https://f.example/y.mp4");
  assert.equal(readEntry("x", "Video: https://f.example/4w.mp4 (15,0 s)").video, "https://f.example/4w.mp4");
});

test("only https video files, and nothing invented when parts are missing", () => {
  assert.equal(readEntry("x", "http://f.example/y.mp4 javascript:a.mp4").video, null);
  assert.deepEqual(readEntry("We Out Here", "hello"), { title: "We Out Here", maker: null, ai: false, video: null, idea: null });
});

test("closing time is read in Eastern, rolls into the next year, and knows summer time", () => {
  const made = Date.UTC(2026, 11, 29) / 1000;
  const at = Date.UTC(2027, 0, 4, 14) / 1000;
  assert.equal(readClosing("Closes Monday, January 4, 10 PM Singapore, 9 AM Eastern. I'll pick", made), at);
  assert.equal(readClosing("Closes Tue Dec 29, 9 AM Eastern (10 PM Singapore).", made), Date.UTC(2026, 11, 29, 14) / 1000);
  assert.equal(readClosing("Closes July 4, 9 AM Eastern", made), Date.UTC(2027, 6, 4, 13) / 1000);
  assert.equal(readClosing("No date here", made), null);
});

test("time left and rules", () => {
  assert.equal(timeLeft(86400 * 5 + 10, 0), "5 days left");
  assert.equal(timeLeft(3700, 0), "1 hour left");
  assert.equal(timeLeft(10, 10), null);
  assert.deepEqual(readRules("RULES\n1. Vertical.\n2. My voice.\n\nTO ENTER"), ["Vertical.", "My voice."]);
});
