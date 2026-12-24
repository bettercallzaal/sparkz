import { test } from "node:test";
import assert from "node:assert/strict";
import { farcasterAppHref, isPhoneBrowser } from "./farcaster-app-link";

const URL_ = "https://farcaster.xyz/~/siwf?channelToken=4TVMDKZE";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const LAPTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36";

test("Android names the Farcaster app and falls back to the web page", () => {
  assert.equal(
    farcasterAppHref(URL_, true),
    "intent://farcaster.xyz/~/siwf?channelToken=4TVMDKZE#Intent;scheme=https;package=com.farcaster.mobile;" +
      "S.browser_fallback_url=https%3A%2F%2Ffarcaster.xyz%2F~%2Fsiwf%3FchannelToken%3D4TVMDKZE;end",
  );
});

test("other phones get the plain link", () => {
  assert.equal(farcasterAppHref(URL_, false), URL_);
});

test("no link until the relay has answered, and never one to another site", () => {
  for (const bad of [undefined, "", "not a url", "http://farcaster.xyz/~/siwf", "https://evil.example/~/siwf", "javascript:alert(1)"]) {
    assert.equal(farcasterAppHref(bad, true), null);
    assert.equal(farcasterAppHref(bad, false), null);
  }
});

test("phones are told apart from laptops", () => {
  assert.equal(isPhoneBrowser(ANDROID), true);
  assert.equal(isPhoneBrowser(IPHONE), true);
  assert.equal(isPhoneBrowser(LAPTOP), false);
});
