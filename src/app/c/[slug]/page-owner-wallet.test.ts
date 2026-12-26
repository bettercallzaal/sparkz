import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import ts from "typescript";

// The public Hearth page must not put hearth.owner_wallet in the element tree it hands to
// client components unless the viewer is the owner or an admin (same rule as the settings
// page, PR 558). The test transpiles the page and runs HearthPage itself, with every import
// stubbed except lib/can-manage, then reads the props of the returned element tree.
// HEARTH_PAGE_AGAINST points it at another copy of the page (used for the red control on main).

const DIR = join(process.cwd(), "src", "app", "c", "[slug]");
const PAGE = process.env.HEARTH_PAGE_AGAINST ?? join(DIR, "page.tsx");
const CAN_MANAGE = pathToFileURL(join(process.cwd(), "src", "lib", "can-manage.ts")).href;
const OWNER_WALLET = "0xabcdef0123456789abcdef0123456789abcdef01";

const G = globalThis as unknown as { __hp: { hearth: unknown; viewer: unknown; admin: boolean; blocked?: string[]; backers?: unknown[] } };

// Return values for the lib functions the page calls while rendering.
const LIB_DEFAULTS: Record<string, string> = {
  getServiceClient:
    "() => { const q = { select() { return q; }, eq() { return q; }, order() { return q; }, maybeSingle: async () => ({ data: globalThis.__hp.hearth }), then(res) { return Promise.resolve({ data: [] }).then(res); } }; return { from: (t) => (t === 'hearth_backers' ? { ...q, select() { return this; }, eq() { return this; }, order() { return this; }, then(res) { return Promise.resolve({ data: globalThis.__hp.backers ?? [] }).then(res); } } : q) }; }",
  viewerIds: "async (claims) => [`fid:${claims?.fid ?? 0}`]",
  publicBackerLabels: "async (ids, viewer) => new Map(ids.map((id) => [id, `public-label for ${viewer}`]))",
  cookies: "async () => ({ get: () => ({ value: globalThis.__hp.viewer ? 'signed-in' : undefined }) })",
  notFound: "() => { throw Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_NOT_FOUND' }); }",
  readSessionClaims: "() => globalThis.__hp.viewer",
  isAdminFid: "() => globalThis.__hp.admin",
  isAdminAddress: "() => false",
  canViewHearth: "() => true",
  hearthPageGate: "async () => ({ visible: true, blockedBy: new Set() })",
  viewerBlockedOwners: "async () => new Set(globalThis.__hp.blocked ?? [])",
  // Same logic as lib/moderation.blockedOwnerOf, so the blocked-viewer case runs the real path.
  blockedOwnerOf:
    "(h, blocked) => { const o = h.owner_fid ? 'fid:' + h.owner_fid : h.owner_wallet ? h.owner_wallet.toLowerCase() : null; return o !== null && blocked.has(o) ? o : null; }",
  viewerBoosted: "() => false",
  hearthOwnerIdentity: "(h) => (h.owner_fid ? 'fid:' + h.owner_fid : h.owner_wallet ? h.owner_wallet.toLowerCase() : null)",
  loadParent: "async () => null",
  loadChildren: "async () => []",
  litBySlug: "() => null",
  isTorch: "() => false",
  unionSets: "() => new Set()",
  playIndex: "() => 0",
  isDotSlug: "() => false",
  httpsHref: "() => null",
  hearthLogo: "() => null",
  connectorIntegrations: "async () => []",
  hearthIntegrations: "() => []",
  hiddenIntegrations: "() => new Set()",
  hearthStatusLabel: "() => 'active'",
  hearthHatConfig: "() => null",
  readContext: "() => ({})",
  readMedia: "() => []",
  hearthPath: "() => '/c/sparkz'",
  maskBacker: "(b) => b",
  canonicalOrigin: "() => 'https://example.test'",
  canVeto: "() => false",
  publicRecord: "async () => []",
  fetchBoostrStats: "async () => null",
  zorConfig: "() => null",
  BOOSTR_HEARTHS: "new Set()",
  RESPECT_LEADERBOARD_HEARTH_SLUG: "'__none__'",
  SESSION_COOKIE: "'sparkz_session'",
  MAX_RESPECT_PEOPLE: "10",
  SONGCHAINN_PARTNER: "'songchainn'",
  songchainnHearthSlug: "() => 'songchainn'",
  loadScArtists: "async () => null",
  loadScArtist: "async () => null",
  loadScSignal: "async () => null",
  artistForHearth: "() => null",
  glowingHearths: "() => new Set()",
};

function runTest(hearth: Record<string, unknown>, viewer: unknown, admin = false, blocked: string[] = []) {
  G.__hp = { hearth, viewer, admin, blocked };
}

test("HearthPage withholds owner_wallet from client component props for non-owners", async (t) => {
  runTest(baseHearth(), null);
  const tempDir = mkdtempSync(join(DIR, ".hearth-page-test-"));
  try {
    const source = readFileSync(PAGE, "utf8");
    // Collect the page's value imports so each one can be replaced by a stub module.
    const sf = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
    const imports = new Map<string, { def: string | null; names: string[] }>();
    sf.forEachChild((node) => {
      if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return;
      const clause = node.importClause;
      if (!clause || clause.isTypeOnly) return;
      const entry = imports.get(node.moduleSpecifier.text) ?? { def: null, names: [] };
      if (clause.name) entry.def = clause.name.text;
      const nb = clause.namedBindings;
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) if (!el.isTypeOnly) entry.names.push((el.propertyName ?? el.name).text);
      }
      imports.set(node.moduleSpecifier.text, entry);
    });

    let compiled = ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;

    let index = 0;
    for (const [specifier, entry] of imports) {
      let target: string;
      if (specifier === "@/lib/can-manage") {
        target = CAN_MANAGE;
      } else {
        const filename = `mock-${index++}.mjs`;
        const lines: string[] = [];
        if (entry.def) lines.push(`export default function ${entry.def.replace(/\W/g, "_")}() { return null; }`);
        for (const name of entry.names) {
          const body = LIB_DEFAULTS[name] ?? "() => null";
          lines.push(`export const ${name} = ${body};`);
        }
        writeFileSync(join(tempDir, filename), lines.join("\n"));
        target = `./${filename}`;
      }
      compiled = compiled.replaceAll(`"${specifier}"`, `"${target}"`);
    }
    const runtimePage = join(tempDir, "page.mjs");
    writeFileSync(runtimePage, compiled);
    const { default: HearthPage } = await import(pathToFileURL(runtimePage).href);
    const render = () => HearthPage({ params: Promise.resolve({ slug: "sparkz" }), searchParams: Promise.resolve({}) });
    // Props reach the client as the serialised element tree; check the raw text of it.
    const payload = async () => JSON.stringify(await render());

    await t.test("anonymous viewer: owner_wallet is not in the tree", async () => {
      runTest(baseHearth(), null);
      assert.equal((await payload()).includes(OWNER_WALLET), false);
    });

    await t.test("signed-in non-owner: owner_wallet is not in the tree", async () => {
      runTest(baseHearth(), { fid: 7, address: "0x1111111111111111111111111111111111111111" });
      assert.equal((await payload()).includes(OWNER_WALLET), false);
    });

    await t.test("signed-in viewer who blocked a wallet-only owner: wallet is not in the tree", async () => {
      runTest(baseHearth({ owner_fid: null }), { fid: 7, address: "0x1111111111111111111111111111111111111111" }, false, [
        OWNER_WALLET,
      ]);
      const out = await payload();
      assert.equal(out.includes(OWNER_WALLET), false);
      // The blocked-creator screen rendered (not the normal page), and carries only the Hearth id.
      assert.equal(out.includes("You blocked this creator"), true);
      assert.equal(out.includes("hearth-1"), true);
    });

    await t.test("owner by wallet still receives owner_wallet for the owner-only controls", async () => {
      runTest(baseHearth({ owner_fid: null }), { fid: null, address: OWNER_WALLET });
      assert.equal((await payload()).includes(OWNER_WALLET), true);
    });

    await t.test("owner by FID still receives owner_wallet", async () => {
      runTest(baseHearth(), { fid: 42, address: null });
      assert.equal((await payload()).includes(OWNER_WALLET), true);
    });

    await t.test("Backers tab shows the public label, never the backer id", async () => {
      runTest(baseHearth(), null);
      G.__hp.backers = [{ id: "row-1", backer_id: "fid:987654", kind: "boost", metadata: {} }];
      const out = await payload();
      assert.equal(out.includes("public-label"), true);
      assert.equal(out.includes("987654"), false);
      // The labels are read for the person looking, so a block or a Friends only profile holds.
      runTest(baseHearth(), { fid: 7, address: null });
      G.__hp.backers = [{ id: "row-1", backer_id: "fid:987654", kind: "boost", metadata: {} }];
      assert.equal((await payload()).includes("public-label for fid:7"), true);
    });

    await t.test("admin receives owner_wallet", async () => {
      runTest(baseHearth(), { fid: 1, address: null }, true);
      assert.equal((await payload()).includes(OWNER_WALLET), true);
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
    delete (globalThis as { __hp?: unknown }).__hp;
  }
});

function baseHearth(overrides: Record<string, unknown> = {}) {
  return {
    id: "hearth-1",
    slug: "sparkz",
    name: "Sparkz",
    bio: null,
    type: "creator",
    status: "active",
    owner_fid: 42,
    owner_wallet: OWNER_WALLET,
    parent_hearth_id: null,
    metadata: { review: "approved" },
    economic_config: {},
    ...overrides,
  };
}
