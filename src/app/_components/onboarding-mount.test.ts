import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ONBOARDING_EVENT } from "@/lib/onboarding";

// The unit runner has no DOM library, and this repo adds none for tests. This mount
// is only enough for React to render Onboarding and run its effects, so a first-visit
// auto-open fails here even if it no longer names shouldShowOnboarding.

class MiniNode {
  ownerDocument: MiniDocument;
  nodeType: number;
  nodeName: string;
  tagName: string;
  childNodes: MiniNode[];
  parentNode: MiniNode | null;
  attributes: Map<string, string>;
  style: { setProperty: () => void; removeProperty: () => void };
  nodeValue: string;
  private listeners: Map<string, Array<(event: Event) => void>>;

  constructor(doc: MiniDocument, type: number, name: string) {
    this.ownerDocument = doc;
    this.nodeType = type;
    this.nodeName = name;
    this.tagName = name;
    this.childNodes = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.style = { setProperty() {}, removeProperty() {} };
    this.nodeValue = "";
    this.listeners = new Map();
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const i = this.parentNode.childNodes.indexOf(this);
    return this.parentNode.childNodes[i + 1] ?? null;
  }

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) return this.nodeValue;
    return this.childNodes.map((child) => child.textContent).join("");
  }

  set textContent(value: string) {
    if (this.nodeType === 3) {
      this.nodeValue = String(value);
      return;
    }
    this.childNodes = [];
    if (value) this.appendChild(this.ownerDocument.createTextNode(String(value)));
  }

  appendChild(child: MiniNode): MiniNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  removeChild(child: MiniNode): MiniNode {
    const i = this.childNodes.indexOf(child);
    if (i >= 0) this.childNodes.splice(i, 1);
    child.parentNode = null;
    return child;
  }

  insertBefore(child: MiniNode, ref: MiniNode | null): MiniNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(child);
    else this.childNodes.splice(i, 0, child);
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.has(name) ? (this.attributes.get(name) ?? null) : null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  addEventListener(type: string, fn: (event: Event) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, fn: (event: Event) => void): void {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(type, list.filter((item) => item !== fn));
  }

  dispatchEvent(event: Event): boolean {
    for (const fn of this.listeners.get(event.type) ?? []) fn(event);
    return true;
  }

  focus(): void {
    this.ownerDocument.activeElement = this;
  }

  contains(node: MiniNode | null): boolean {
    let current: MiniNode | null = node;
    while (current) {
      if (current === this) return true;
      current = current.parentNode;
    }
    return false;
  }
}

class MiniDocument {
  nodeType = 9;
  activeElement: MiniNode | null = null;
  defaultView: MiniWindow | null = null;
  documentElement: MiniNode;
  body: MiniNode;

  constructor() {
    this.documentElement = this.createElement("html");
    this.body = this.createElement("body");
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }

  createElement(tag: string): MiniNode {
    return new MiniNode(this, 1, tag.toUpperCase());
  }

  createElementNS(_ns: string, tag: string): MiniNode {
    return this.createElement(tag);
  }

  createTextNode(text: string): MiniNode {
    const node = new MiniNode(this, 3, "#text");
    node.nodeValue = String(text);
    return node;
  }

  createComment(text: string): MiniNode {
    const node = new MiniNode(this, 8, "#comment");
    node.nodeValue = String(text ?? "");
    return node;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class MiniWindow extends EventTarget {
  document: MiniDocument;
  localStorage: Pick<Storage, "getItem" | "setItem">;
  HTMLElement = MiniNode;
  // So an auto-open that reads the path fails on the assertions below, not by crashing.
  location = { pathname: "/" };
  HTMLIFrameElement = function HTMLIFrameElement() {};
  Node = MiniNode;
  getComputedStyle = () => ({ getPropertyValue: () => "" });

  constructor(doc: MiniDocument, store: Map<string, string>) {
    super();
    this.document = doc;
    this.localStorage = {
      getItem: (key) => (store.has(key) ? (store.get(key) ?? null) : null),
      setItem: (key, value) => {
        store.set(key, String(value));
      },
    };
    doc.defaultView = this;
  }
}

function installDom(store: Map<string, string>): { doc: MiniDocument; win: MiniWindow } {
  const doc = new MiniDocument();
  const win = new MiniWindow(doc, store);
  Object.assign(globalThis, {
    window: win,
    document: doc,
    HTMLElement: MiniNode,
    HTMLIFrameElement: win.HTMLIFrameElement,
    Node: MiniNode,
    localStorage: win.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  return { doc, win };
}

async function loadOnboarding(): Promise<{ Onboarding: () => ReturnType<typeof createElement>; dir: string }> {
  // Inside the repo so Node can resolve react from this file's imports.
  const dir = mkdtempSync(join(process.cwd(), ".onboarding-mount-"));
  const transpile = (srcPath: string, outName: string, rewrite?: (source: string) => string) => {
    let source = readFileSync(srcPath, "utf8");
    if (rewrite) source = rewrite(source);
    const out = ts.transpileModule(source, {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const file = join(dir, outName);
    writeFileSync(file, out);
    return file;
  };

  writeFileSync(
    join(dir, "link.mjs"),
    `import React from "react";
export default function Link({ href, children, ...props }) {
  return React.createElement("a", { href, ...props }, children);
}
`,
  );
  transpile(join(process.cwd(), "src", "app", "_components", "Flame.tsx"), "flame.mjs");
  const file = transpile(
    join(process.cwd(), "src", "app", "_components", "Onboarding.tsx"),
    "onboarding.mjs",
    (source) =>
      source.replace('from "next/link"', 'from "./link.mjs"').replace('from "./Flame"', 'from "./flame.mjs"'),
  );

  const mod = (await import(pathToFileURL(file).href)) as { default: () => ReturnType<typeof createElement> };
  return { Onboarding: mod.default, dir };
}

test("a fresh device mounts the intro closed, and Support still opens it", async () => {
  const store = new Map<string, string>();
  const { doc, win } = installDom(store);
  const { Onboarding, dir } = await loadOnboarding();
  let root: Root | null = null;

  try {
    await act(async () => {
      root = createRoot(doc.body as unknown as Element);
      root.render(createElement(Onboarding));
    });

    assert.equal(store.has("sparkz_onboarding_seen"), false);
    assert.equal(doc.body.textContent.includes("What Sparkz is"), false);
    assert.equal(doc.body.textContent.includes("1 of 3"), false);

    await act(async () => {
      win.dispatchEvent(new Event(ONBOARDING_EVENT));
    });

    assert.match(doc.body.textContent, /What Sparkz is/);
    assert.match(doc.body.textContent, /1 of 3/);
  } finally {
    await act(async () => {
      root?.unmount();
    });
    rmSync(dir, { recursive: true, force: true });
  }
});
