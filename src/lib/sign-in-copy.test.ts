import test from "node:test";
import assert from "node:assert/strict";
import { signInWaysSentence } from "./sign-in-copy";

test("names only the providers that are on, Farcaster last", () => {
  assert.equal(
    signInWaysSentence({ apple: true, github: true }),
    "Find a Hearth you believe in and boost it. It is free, and you can sign in with Apple, GitHub or Farcaster.",
  );
});

test("falls back to Farcaster alone when nothing else is on", () => {
  assert.match(signInWaysSentence({}), /sign in with Farcaster\.$/);
});

test("lists Google and email when they are on", () => {
  assert.match(
    signInWaysSentence({ apple: true, google: true, github: true, email: true }),
    /Apple, Google, GitHub, email or Farcaster\./,
  );
});
