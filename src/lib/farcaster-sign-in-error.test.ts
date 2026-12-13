import test from "node:test";
import assert from "node:assert/strict";
import { farcasterSignInErrorText } from "./farcaster-sign-in-error";

test("a polling timeout says to come back and tap Sign in again", () => {
  assert.match(
    farcasterSignInErrorText({ errCode: "unavailable", message: "Polling timed out after 300000ms" }),
    /timed out\. If you approved it in the Farcaster app, come back here and tap Sign in again\./,
  );
});

test("any other failure names its code", () => {
  assert.equal(
    farcasterSignInErrorText({ errCode: "unauthorized", message: "Invalid signature" }),
    "Farcaster sign-in did not finish (unauthorized). Try again.",
  );
});

test("an empty error still gives a line", () => {
  assert.equal(farcasterSignInErrorText(undefined), "Farcaster sign-in did not finish. Try again.");
});
