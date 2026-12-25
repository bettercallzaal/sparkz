import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as heardPlays from "@/lib/heard-plays";
import { sparkHeat } from "@/lib/spark-heat";

// Zaal, 25 Dec 2026: a song's streams stayed on 3 after he listened. This runs the real
// SparkCount against a few lines of hooks and one fake number element. The count-up writes
// straight to that element, so a changed number has to survive the effect's clean-up.

type Effect = { deps: unknown[]; cleanup?: () => void };
type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown } };

const slots: unknown[] = [];
let cursor = 0;
let pending: (() => void)[] = [];
const react = {
  useState(initial: unknown) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], (v: unknown) => (slots[i] = v)];
  },
  useRef(initial: unknown) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = { current: initial };
    return slots[i];
  },
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
  useEffect(run: () => void | (() => void), deps: unknown[]) {
    const i = cursor++;
    const last = slots[i] as Effect | undefined;
    if (last && deps.every((d, n) => Object.is(d, last.deps[n]))) return;
    pending.push(() => {
      last?.cleanup?.();
      slots[i] = { deps, cleanup: run() || undefined };
    });
  },
};
const jsx = (type: unknown, props: Node["props"]): Node => ({ type, props });
const stubs: Record<string, unknown> = {
  react,
  "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
  "./Flame": { default: "flame" },
  "@/lib/heard-plays": heardPlays,
  "@/lib/spark-heat": { sparkHeat },
};
const compiled = ts.transpileModule(readFileSync(new URL("./SparkCountProof.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} as { default: (p: { n: number; songId?: string }) => Node } };
new Function("require", "module", "exports", compiled)((name: string) => stubs[name], mod, mod.exports);

let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
let frames: ((t: number) => void)[] = [];
Object.assign(globalThis, {
  window: { matchMedia: () => ({ matches: false }) },
  IntersectionObserver: class {
    constructor(cb: typeof seen) {
      seen = cb;
    }
    observe() {}
    disconnect() {}
  },
  requestAnimationFrame: (f: (t: number) => void) => frames.push(f),
  cancelAnimationFrame: () => (frames = []),
});

const numberEl = { textContent: "" };
const find = (x: unknown): Node | null => {
  if (Array.isArray(x)) return x.map(find).find(Boolean) ?? null;
  if (!x || typeof x !== "object") return null;
  const node = x as Node;
  return String(node.props?.className ?? "").includes("spark-count-n") ? node : find(node.props?.children);
};

/** Renders like React: the number goes in the element first, then the effects run. */
function render(props: { n: number; songId?: string }) {
  cursor = 0;
  const root = mod.exports.default(props);
  (root.props.ref as { current: unknown }).current = {};
  const number = find(root);
  assert.ok(number);
  (number.props.ref as { current: unknown }).current = numberEl;
  numberEl.textContent = String(number.props.children);
  const run = pending;
  pending = [];
  run.forEach((f) => f());
}

for (const plays of [3, 12]) {
  test(`${plays} streams becomes ${plays + 1} on the page after a counted play`, () => {
    slots.length = 0;
    const song = { n: plays, songId: `song-${plays}` };
    render(song);
    seen?.([{ isIntersecting: true }]);
    render(song);
    while (frames.length) frames.shift()?.(performance.now() + 5000);
    assert.equal(numberEl.textContent, String(plays));
    heardPlays.playCounted(song.songId, plays);
    render(song);
    assert.equal(numberEl.textContent, String(plays + 1));
  });
}
