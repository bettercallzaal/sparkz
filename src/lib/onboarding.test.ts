import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ONBOARDING_CLOSED,
  ONBOARDING_KEY,
  ONBOARDING_SCREENS,
  markOnboardingSeen,
  onOnboardingRequest,
  onboardingReducer,
  requestOnboarding,
  shouldShowOnboarding,
  type SeenStore,
} from "./onboarding";

// A Map-backed stand-in for localStorage.
function memoryStore(): SeenStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

const throwing: SeenStore = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

test("an unseen device is still recorded as not seen (the intro does not open from this)", () => {
  assert.equal(shouldShowOnboarding(memoryStore()), true);
});

test("does not show again after skip or done (both mark it seen)", () => {
  const store = memoryStore();
  markOnboardingSeen(store);
  assert.equal(store.data.get(ONBOARDING_KEY), "1");
  assert.equal(shouldShowOnboarding(store), false);
});

test("no storage or blocked storage: never shows by itself, and marking does not throw", () => {
  assert.equal(shouldShowOnboarding(null), false);
  assert.equal(shouldShowOnboarding(throwing), false);
  assert.doesNotThrow(() => markOnboardingSeen(throwing));
  assert.doesNotThrow(() => markOnboardingSeen(null));
});

test("next walks the screens, back stops at the first, close resets", () => {
  let s = onboardingReducer(ONBOARDING_CLOSED, { type: "open" });
  assert.deepEqual(s, { open: true, step: 0 });
  s = onboardingReducer(s, { type: "back" });
  assert.equal(s.step, 0);
  for (let i = 1; i < ONBOARDING_SCREENS.length; i++) {
    s = onboardingReducer(s, { type: "next" });
    assert.deepEqual(s, { open: true, step: i });
  }
  assert.deepEqual(onboardingReducer(s, { type: "next" }), ONBOARDING_CLOSED);
  assert.deepEqual(onboardingReducer(s, { type: "close" }), ONBOARDING_CLOSED);
});

test("re-open works after it was seen, and starts at screen one", () => {
  const store = memoryStore();
  markOnboardingSeen(store);
  assert.equal(shouldShowOnboarding(store), false);

  const target = new EventTarget();
  let state = ONBOARDING_CLOSED;
  const off = onOnboardingRequest(target, () => {
    state = onboardingReducer(state, { type: "open" });
  });
  requestOnboarding(target);
  assert.deepEqual(state, { open: true, step: 0 });

  // Re-opening mid-way also goes back to screen one.
  state = onboardingReducer(state, { type: "next" });
  requestOnboarding(target);
  assert.deepEqual(state, { open: true, step: 0 });

  off();
  state = ONBOARDING_CLOSED;
  requestOnboarding(target);
  assert.deepEqual(state, ONBOARDING_CLOSED);
});

test("three screens: what Sparkz is, what a Hearth is, the first step", () => {
  assert.deepEqual(
    ONBOARDING_SCREENS.map((s) => s.title),
    ["What Sparkz is", "What a Hearth is", "Your first step"],
  );
});

test("copy keeps the Sparkz framing: no percentages, no raise or investment words, Respect not sold", () => {
  const text = ONBOARDING_SCREENS.flatMap((s) => [s.title, ...s.body]).join(" ");
  assert.doesNotMatch(text, /%|\bpercent/i);
  assert.doesNotMatch(text, /\braise|\binvest|\breturns?\b|\bprofit|\bbuy respect|\bsell respect/i);
  assert.doesNotMatch(text, /\u2014/); // no em dash
});

test("the intro is mounted in the root layout, stays closed on load, and opens from /support", () => {
  const layout = readFileSync(join(process.cwd(), "src", "app", "layout.tsx"), "utf8");
  assert.match(layout, /<Onboarding \/>/);
  const support = readFileSync(join(process.cwd(), "src", "app", "support", "page.tsx"), "utf8");
  assert.match(support, /<OnboardingReopen \/>/);
  const component = readFileSync(join(process.cwd(), "src", "app", "_components", "Onboarding.tsx"), "utf8");
  assert.match(component, /onOnboardingRequest/);
  assert.doesNotMatch(component, /shouldShowOnboarding|onboardingSkipsPath/);
  assert.match(component, /Show the intro/);
  assert.doesNotMatch(component, /Show the intro again/);
});

test("the intro waits on task pages like the Discord hat link", async () => {
  const { onboardingSkipsPath } = await import("./onboarding");
  assert.equal(onboardingSkipsPath("/link/discord"), true);
  assert.equal(onboardingSkipsPath("/"), false);
  assert.equal(onboardingSkipsPath("/linker"), false);
});
