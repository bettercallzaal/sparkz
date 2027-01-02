import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as session from "@/lib/auth-session-client";
import { boosterIds } from "@/lib/boost-state";
import { refreshMe } from "@/lib/view-as";
import type { SessionClaims } from "@/lib/session";

// Job 5: on a shared browser one person's "Backed" stopped the next person from backing.
// This runs the real BackButton from SongchainnSongs.tsx against a few lines of hooks, one
// localStorage (the shared browser) and a fake server whose session can change.

type Effect = { deps: unknown[]; cleanup?: () => void };
type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
type Who = { fid?: number; address?: string; accountId?: string } | null;

const slots: unknown[] = [];
let cursor = 0;
let pending: (() => void)[] = [];
let pathname = "/";
let inApp = false;

const react = {
  useState(initial: unknown) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], (v: unknown) => (slots[i] = typeof v === "function" ? v(slots[i]) : v)];
  },
  useRef(initial: unknown) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = { current: initial };
    return slots[i];
  },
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
  "next/link": { default: "a" },
  "next/navigation": { usePathname: () => pathname },
  "./Flame": { default: "flame" },
  "./SparkCount": { default: "spark-count" },
  "./SongPlayer": {},
  "./useSongAudio": {},
  "@/lib/songchainn-site": {},
  "@/lib/auth-session-client": session,
  "react-dom": { createPortal: (node: unknown) => node },
  "./NativeShell": { isShell: () => inApp },
};

const source = readFileSync(new URL("./SongchainnSongs.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = { exports: {} as { BackButton: (p: { songId: string; title: string }) => Node } };
new Function("require", "module", "exports", compiled)((name: string) => stubs[name], mod, mod.exports);

const deleteCompiled = ts.transpileModule(readFileSync(new URL("./DeleteAccount.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const deleteMod = { exports: {} as { default: () => Node } };
new Function("require", "module", "exports", deleteCompiled)((name: string) => stubs[name], deleteMod, deleteMod.exports);
const DeleteAccount = deleteMod.exports.default;

const stored = new Map<string, string>();
const tab = new EventTarget();
const localStorage = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
  key: (i: number) => [...stored.keys()][i] ?? null,
  get length() {
    return stored.size;
  },
};
Object.assign(globalThis, {
  document: { body: null },
  window: {
    localStorage,
    addEventListener: tab.addEventListener.bind(tab),
    removeEventListener: tab.removeEventListener.bind(tab),
    dispatchEvent: tab.dispatchEvent.bind(tab),
  },
});

let who: Who = null;
let meDown = false;
/** Runs once, after the server has accepted a support request and before the browser hears. */
let afterSupport: (() => void) | null = null;
/** While set, the next session read is answered for who was signed in when asked, but not until it resolves. */
let holdMe: Promise<void> | null = null;
let meReads = 0;
/** While set, the accepted support reply does not reach the browser until it resolves. */
let holdSupport: Promise<void> | null = null;

function holdNextRead(): () => void {
  let release = () => {};
  holdMe = new Promise<void>((r) => (release = r));
  return release;
}
globalThis.fetch = (async (url: string) => {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  if (url === "/api/auth/me") {
    meReads++;
    if (meDown) return reply(500, { ok: false });
    const answer = reply(200, { ok: true, data: { fid: who?.fid ?? null, address: who?.address ?? null, accountId: who?.accountId ?? null } });
    const held = holdMe;
    holdMe = null;
    await held;
    return answer;
  }
  if (url === "/api/auth/logout") {
    who = null;
    return reply(200, { ok: true });
  }
  if (url === "/api/auth/siwe") {
    who = bob;
    return reply(200, { ok: true });
  }
  if (url === "/api/account/delete") return reply(200, { ok: true });
  if (url === "/api/auth/email/verify" || url === "/api/auth/google/native") {
    who = bob;
    return reply(200, { ok: true });
  }
  assert.equal(url, "/api/partners/songchainn/support");
  if (!who) return reply(401, { ok: false });
  const accepted = reply(200, { ok: true, data: { counted: true, backerIds: boosterIds(who as SessionClaims) } });
  afterSupport?.();
  afterSupport = null;
  const held = holdSupport;
  holdSupport = null;
  await held;
  return accepted;
}) as typeof fetch;

function render(): Node {
  cursor = 0;
  const tree = mod.exports.BackButton({ songId: "song-1", title: "A Song" });
  const effects = pending;
  pending = [];
  effects.forEach((run) => run());
  return tree;
}

/** Let requests answer, then redraw until nothing changes. */
async function settle() {
  for (let i = 0; i < 4; i++) {
    render();
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** A page load: a new component in the same browser. */
async function load(next: Who) {
  who = next;
  for (const s of slots) (s as Effect | undefined)?.cleanup?.();
  slots.length = 0;
  await settle();
}

function button() {
  const [el, note] = render().props.children as [Node, Node | null];
  const label = (el.props.children as unknown[])[1];
  return { label, disabled: el.props.disabled, click: el.props.onClick as () => void, note };
}

async function tap() {
  button().click();
  await settle();
}

const alice = { fid: 11 };
const bob = { accountId: "bob-account" };

test("two accounts in one browser: one person's Backed does not stop the other", async () => {
  stored.clear();
  await load(alice);
  assert.equal(button().label, "Back");
  await tap();
  assert.equal(button().label, "Backed");

  await load(bob);
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
  await tap();
  assert.equal(button().label, "Backed");

  await load(bob);
  assert.equal(button().label, "Backed");
  await load(alice);
  assert.equal(button().label, "Back");
});

test("signed out shows Back, and a tap asks to sign in", async () => {
  stored.clear();
  await load(alice);
  await tap();
  await load(null);
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
  await tap();
  assert.ok(button().note);
  assert.equal(button().label, "Back");
});

test("the song list saved before this change belongs to nobody", async () => {
  stored.clear();
  stored.set("sparkz:backed-songs", JSON.stringify(["song-1"]));
  await load(bob);
  assert.equal(button().label, "Back");
  await load(null);
  assert.equal(button().label, "Back");
});

test("a button that stays mounted follows the account on the next page or focus", async () => {
  stored.clear();
  await load(alice);
  await tap();

  who = bob;
  pathname = "/profile";
  await settle();
  assert.equal(button().label, "Back");
  assert.equal(button().note, null);

  await tap();
  who = alice;
  tab.dispatchEvent(new Event("focus"));
  await settle();
  assert.equal(button().label, "Back");
});

test("linking a second sign-in keeps Backed", async () => {
  stored.clear();
  await load(bob);
  await tap();
  await load({ ...bob, address: "0xabc" });
  assert.equal(button().label, "Backed");
});

test("a failed session read leaves the button as it was", async () => {
  stored.clear();
  await load(alice);
  await tap();
  meDown = true;
  pathname = "/explore";
  await settle();
  assert.equal(button().label, "Backed");
  meDown = false;
});

test("an account switch while a back is in flight keeps nothing for the account that left", async () => {
  stored.clear();
  await load(alice);
  afterSupport = () => (who = bob);
  await tap();
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
  assert.equal(button().note, null);
  assert.deepEqual(backedLists(), []);

  await load(bob);
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
});

test("signing out or switching on the same page frees the button without a focus", async () => {
  stored.clear();
  await load(alice);
  await tap();

  await session.signOut();
  await settle();
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);

  await load(alice);
  await tap();
  assert.equal(button().label, "Backed");
  await session.exchangeSiwe("message", "signature");
  await settle();
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
});

test("a sign-out in another tab frees the button", async () => {
  stored.clear();
  await load(alice);
  await tap();
  who = null;
  tab.dispatchEvent(Object.assign(new Event("storage"), { key: "sparkz:session-changed" }));
  await settle();
  assert.equal(button().label, "Back");
});

const otherTab = () => Object.assign(new Event("storage"), { key: "sparkz:session-changed" });

test("a late session read after a back does not mark the next account Backed", async () => {
  stored.clear();
  await load(alice);
  let release = () => {};
  afterSupport = () => (release = holdNextRead());
  await tap();
  await session.exchangeSiwe("message", "signature");
  await settle();
  release();
  await settle();
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
  assert.equal(button().note, null);
  assert.deepEqual(backedLists(), []);
});

test("a sign-out in another tab is not answered by a read already on its way", async () => {
  stored.clear();
  await load(alice);
  await tap();
  const release = holdNextRead();
  tab.dispatchEvent(new Event("focus"));
  who = null;
  tab.dispatchEvent(otherTab());
  await settle();
  release();
  await settle();
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
});

test("a sign-out frees the button even when the next session read fails", async () => {
  stored.clear();
  await load(alice);
  await tap();
  meDown = true;
  await session.signOut();
  await settle();
  meDown = false;
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
  assert.equal(button().note, null);
});

test("a sign-out while a back is in flight, with the read failing, does not show Backed", async () => {
  stored.clear();
  await load(alice);
  let release = () => {};
  afterSupport = () => (release = holdNextRead());
  await tap();
  meDown = true;
  await session.signOut();
  await settle();
  release();
  await settle();
  meDown = false;
  assert.equal(button().label, "Back");
  assert.equal(button().disabled, false);
  assert.deepEqual(backedLists(), []);
});

test("buttons that hear one other-tab change still share one read", async () => {
  const reads: Promise<unknown>[] = [];
  const listen = () => void reads.push(session.currentBackerIds());
  const stop = [session.onSessionChange(listen), session.onSessionChange(listen)];
  meReads = 0;
  tab.dispatchEvent(otherTab());
  await Promise.all(reads);
  stop.forEach((s) => s());
  assert.equal(meReads, 1);
});

// ORD-1027: the lists are saved under an account id, so on a shared device they must not
// outlive that person's session.
const backedLists = () => [...stored.keys()].filter((k) => k.startsWith("sparkz:backed-songs:"));

/** Alice backs a song, then the page is left: no button is mounted to notice anything. */
async function aliceBacksAndLeaves() {
  stored.clear();
  await load(alice);
  await tap();
  assert.deepEqual(backedLists(), ["sparkz:backed-songs:fid:11"]);
  for (const s of slots) (s as Effect | undefined)?.cleanup?.();
  slots.length = 0;
}

const pause = () => new Promise((r) => setTimeout(r, 10));

test("sign-out clears the saved Backed lists", async () => {
  await aliceBacksAndLeaves();
  await session.signOut();
  assert.deepEqual(backedLists(), []);
});

test("signing in as another account clears the last one's list", async () => {
  await aliceBacksAndLeaves();
  await session.exchangeSiwe("message", "signature");
  await pause();
  assert.deepEqual(backedLists(), []);
});

test("an account change by redirect or reload is cleared by the header's session read", async () => {
  await aliceBacksAndLeaves();
  who = bob;
  await refreshMe();
  assert.deepEqual(backedLists(), []);
});

test("In the app, Delete your Sparkz data clears the saved Backed lists", async () => {
  await aliceBacksAndLeaves();
  inApp = true;
  let reloaded = false;
  Object.assign((globalThis as unknown as { window: object }).window, { location: { reload: () => (reloaded = true) } });
  // Open the sheet, then press its own delete button.
  const draw = () => {
    cursor = 0;
    return DeleteAccount();
  };
  const find = (node: unknown, label: string): Node | null => {
    if (Array.isArray(node)) return node.map((n) => find(n, label)).find(Boolean) ?? null;
    if (!node || typeof node !== "object") return null;
    const el = node as Node;
    if (el.type === "button" && el.props.children === label) return el;
    return find(el.props.children, label);
  };
  (find(draw(), "Delete your Sparkz data")?.props.onClick as () => void)();
  (find(draw(), "Delete my Sparkz data")?.props.onClick as () => void)();
  await pause();
  inApp = false;
  assert.equal(reloaded, true);
  assert.deepEqual(backedLists(), []);
});

test("On the website, deleting is by email: no delete button, and the email says who is asking", async () => {
  await aliceBacksAndLeaves();
  const draw = () => {
    cursor = 0;
    return DeleteAccount();
  };
  const all = (node: unknown): Node[] =>
    Array.isArray(node) ? node.flatMap(all) : node && typeof node === "object" ? [node as Node, ...all((node as Node).props.children)] : [];
  const named = (label: string) => all(draw()).find((n) => n.props.children === label);
  (named("Delete your Sparkz data")?.props.onClick as () => void)();
  await pause();
  assert.equal(named("Delete my Sparkz data"), undefined);
  const link = named("Write the email")?.props as unknown as { href: string };
  const asked = new URL(link.href);
  assert.equal(asked.protocol + asked.pathname, "mailto:info@thezao.com");
  const body = asked.searchParams.get("body") ?? "";
  assert.ok(body.includes("signed in to Sparkz as: "));
  assert.ok(!body.includes("(your Farcaster name"), body);
});

/** Alice taps Back, the button leaves the page, and another tab signs out before the reply is used. */
async function signOutElsewhereAfterTap(during: () => void) {
  stored.clear();
  await load(alice);
  afterSupport = () => {
    during();
    for (const s of slots) (s as Effect | undefined)?.cleanup?.();
  };
  button().click();
}

function otherTabSignsOut() {
  who = null;
  session.clearBacked();
  stored.set("sparkz:session-changed", "signed-out-elsewhere");
}

test("a sign-out in another tab, with the read after a back failing, saves nothing", async () => {
  await signOutElsewhereAfterTap(() => {
    otherTabSignsOut();
    meDown = true;
  });
  await pause();
  meDown = false;
  assert.deepEqual(backedLists(), []);
});

test("a read answered before a sign-out in another tab, but arriving after it, saves nothing", async () => {
  let release = () => {};
  await signOutElsewhereAfterTap(() => (release = holdNextRead()));
  await pause();
  otherTabSignsOut();
  release();
  await pause();
  assert.deepEqual(backedLists(), []);
});

test("a sign-out the server never hears still stops a late save", async () => {
  let release = () => {};
  await signOutElsewhereAfterTap(() => (release = holdNextRead()));
  await pause();
  const online = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new TypeError("offline");
  }) as typeof fetch;
  await assert.rejects(session.signOut());
  globalThis.fetch = online;
  release();
  await pause();
  assert.deepEqual(backedLists(), []);
});

test("sign-out also removes the list saved before lists had an account id", async () => {
  stored.clear();
  stored.set("sparkz:backed-songs", JSON.stringify(["song-1"]));
  await session.signOut();
  assert.equal(stored.has("sparkz:backed-songs"), false);
});

// Sign-ins that reload the page still have to tell a tab whose back is in flight.
const otherTabSignIns: [string, () => Promise<unknown>][] = [
  ["email", () => session.emailCodeVerify("bob@example.com", "123456", false)],
  ["Google", () => session.googleTokenSignIn("token", false)],
  [
    "an Apple or GitHub redirect",
    async () => {
      who = bob;
      const doc = { cookie: "sparkz_signed_in=1" };
      Object.assign(globalThis, { document: doc });
      await refreshMe();
      delete (globalThis as { document?: unknown }).document;
      assert.match(doc.cookie, /Max-Age=0/);
    },
  ],
];

for (const [name, signIn] of otherTabSignIns) {
  test(`sign-in by ${name} in another tab, with the read after a back failing, saves nothing`, async () => {
    let release = () => {};
    holdSupport = new Promise<void>((r) => (release = r));
    await signOutElsewhereAfterTap(() => {});
    await pause();
    await signIn();
    meDown = true;
    release();
    await pause();
    meDown = false;
    assert.deepEqual(backedLists(), []);
  });

  test(`sign-in by ${name} in another tab stops a back whose read was answered before it`, async () => {
    let release = () => {};
    await signOutElsewhereAfterTap(() => (release = holdNextRead()));
    await pause();
    await signIn();
    release();
    await pause();
    assert.deepEqual(backedLists(), []);
  });
}

test("a failed session read after a back shows Backed but saves nothing", async () => {
  stored.clear();
  await load(alice);
  afterSupport = () => (meDown = true);
  await tap();
  meDown = false;
  assert.equal(button().label, "Backed");
  assert.deepEqual(backedLists(), []);
});
