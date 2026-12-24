// Three-screen intro (ORD-1045 item 2, Zaal 2026-11-29). It does not open on its own:
// a visitor opens it from /support. Every screen can be skipped. Skip, Done and the
// link out mark it seen. Opening it again starts at screen one.
//
// "Seen" is kept in the browser's localStorage (no account, no database table), the same
// way HearthActivity keeps its "last look". In the iPhone app that is the WKWebView's
// localStorage, which persists across launches. This module holds no React, so the rules
// are testable with node:test; the component is src/app/_components/Onboarding.tsx.
//
// Copy reuses wording the app already uses (home page, lore, manifesto, /start), so the
// intro makes no claim the rest of Sparkz does not.

export const ONBOARDING_KEY = "sparkz_onboarding_seen";
export const ONBOARDING_EVENT = "sparkz:onboarding";

export interface OnboardingScreen {
  title: string;
  body: string[];
}

export const ONBOARDING_SCREENS: readonly OnboardingScreen[] = [
  {
    title: "What Sparkz is",
    body: [
      "Sparkz is The ZAO's home for ZAO projects.",
      "Every backer, helper and show is part of the record, and it stays in the open.",
    ],
  },
  {
    title: "What a Hearth is",
    body: [
      "Every project gets a Hearth. A Hearth is a project's home: its story, its people, and a record of everyone who helped it burn.",
      "Every show, drop and launch is a Spark that grows it.",
    ],
  },
  {
    title: "Your first step",
    body: [
      "See the Hearths live in The ZAO. Open one to read its story and see who backs it and helps it.",
      "Have a ZAO project? Join The ZAO, then propose yours.",
    ],
  },
];

/** The part of Storage this module needs, so tests can pass a plain object. */
export type SeenStore = Pick<Storage, "getItem" | "setItem">;

// Pages someone lands on to finish one task from elsewhere (the Discord hat link from PlugZ).
// The intro does not open on load anywhere; these paths stay listed so that rule is explicit.
const TASK_PATHS = ["/link/"];

export function onboardingSkipsPath(pathname: string): boolean {
  return TASK_PATHS.some((p) => pathname.startsWith(p));
}

/**
 * True when this device has not finished or skipped the intro. A store that is missing or
 * throws (server render, storage blocked) answers false. The intro does not open from this
 * on its own; /support still opens it.
 */
export function shouldShowOnboarding(store: SeenStore | null): boolean {
  if (!store) return false;
  try {
    return store.getItem(ONBOARDING_KEY) === null;
  } catch {
    return false;
  }
}

/** Record that this device has seen the intro (finished it or skipped it). */
export function markOnboardingSeen(store: SeenStore | null): void {
  if (!store) return;
  try {
    store.setItem(ONBOARDING_KEY, "1");
  } catch {
    // Storage blocked: nothing to keep, and shouldShowOnboarding already says no there.
  }
}

export interface OnboardingState {
  open: boolean;
  step: number;
}

export type OnboardingAction =
  | { type: "open" }
  | { type: "next" }
  | { type: "back" }
  | { type: "close" };

export const ONBOARDING_CLOSED: OnboardingState = { open: false, step: 0 };

/** Open always starts at screen one, including when /support opens it again. */
export function onboardingReducer(state: OnboardingState, action: OnboardingAction): OnboardingState {
  const last = ONBOARDING_SCREENS.length - 1;
  switch (action.type) {
    case "open":
      return { open: true, step: 0 };
    case "next":
      return state.step >= last ? ONBOARDING_CLOSED : { ...state, step: state.step + 1 };
    case "back":
      return { ...state, step: Math.max(0, state.step - 1) };
    case "close":
      return ONBOARDING_CLOSED;
  }
}

/** Ask the mounted intro to open (the "Show the intro" button on /support). */
export function requestOnboarding(target: EventTarget): void {
  target.dispatchEvent(new Event(ONBOARDING_EVENT));
}

/** Listen for requestOnboarding; returns the unsubscribe. */
export function onOnboardingRequest(target: EventTarget, listener: () => void): () => void {
  target.addEventListener(ONBOARDING_EVENT, listener);
  return () => target.removeEventListener(ONBOARDING_EVENT, listener);
}
