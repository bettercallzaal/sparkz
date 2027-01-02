import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";

const DIR = join(process.cwd(), "src", "app", "c", "[slug]", "settings");
const LIVE_PAGE = join(DIR, "page.tsx");
const PAGE = process.env.SETTINGS_PAGE_AGAINST ?? LIVE_PAGE;
const OWNER_WALLET = "0xabcdef0123456789abcdef0123456789abcdef01";

test("HearthSettingsPage denies hidden Hearths and withholds owner_wallet from non-owners", async (t) => {
  const activeHearth = { ...baseHearth() };
  const activeViewer: { fid: number | null; address: string | null } | null = null;
  Object.assign(globalThis, { __settingsTestHearth: activeHearth, __settingsTestViewer: activeViewer });

  const tempDir = mkdtempSync(join(DIR, ".settings-page-test-"));
  const runtimePage = join(tempDir, "page.mjs");
  const source = readFileSync(PAGE, "utf8");
  let compiled = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const mocks = new Map<string, string>();
  for (const name of [
    "VisibilitySettings",
    "LinkFarcasterForm",
    "LinkEmpireForm",
    "EditHearthForm",
    "SleepHearthButton",
    "OwnerBackers",
    "SharePreview",
    "SparksPanel",
  ]) {
    mocks.set(`@/app/_components/${name}`, `import React from "react"; export default function ${name}(props) { return React.createElement(React.Fragment, null, React.createElement("i", { "data-component": "${name}" }), props.children ?? null); }`);
  }
  mocks.set("@/app/_components/OwnerOnly", `import React from "react"; export default function OwnerOnly({ children }) { return React.createElement(React.Fragment, null, children); }`);
  mocks.set("@/app/_components/SettingsTabs", `import React from "react"; export default function SettingsTabs({ panes }) { return React.createElement(React.Fragment, null, ...panes.map((p) => React.createElement("div", { key: p.id }, p.content))); }`);
  mocks.set("@/app/_components/SettingsHero", `import React from "react"; export default function SettingsHero({ name, line, children }) { return React.createElement("header", null, name, line, children); }`);
  mocks.set("next/link", `import React from "react"; export default function Link({ href, children, ...props }) { return React.createElement("a", { href, ...props }, children); }`);
  mocks.set("next/navigation", `export function notFound() { throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_NOT_FOUND" }); }`);
  mocks.set("next/headers", `export async function cookies() { return { get: () => ({ value: globalThis.__settingsTestViewer ? "signed-in" : undefined }) }; }`);
  mocks.set("@/lib/supabase/server", `export function getServiceClient() { return { from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: globalThis.__settingsTestHearth }) }) }; }`);
  mocks.set("@/lib/session", `export const SESSION_COOKIE = "sparkz_session"; export function readSessionClaims() { return globalThis.__settingsTestViewer; } export function isFreshAdmin() { return false; }`);
  mocks.set("@/lib/admin-identities", `export function isAdminAddress() { return false; } export function isAdminFid() { return false; }`);

  try {
    let index = 0;
    for (const [specifier, mockSource] of mocks) {
      const filename = `mock-${index++}.mjs`;
      writeFileSync(join(tempDir, filename), mockSource);
      compiled = compiled.replaceAll(`"${specifier}"`, `"./${filename}"`);
    }
    writeFileSync(runtimePage, compiled);
    const { default: HearthSettingsPage } = await import(pathToFileURL(runtimePage).href);

    await t.test("anonymous viewer gets notFound for a hidden Hearth before rendering", async () => {
      Object.assign(globalThis, {
        __settingsTestHearth: baseHearth({ metadata: { review: "pending" } }),
        __settingsTestViewer: null,
      });
      await assert.rejects(
        HearthSettingsPage({ params: Promise.resolve({ slug: "sparkz" }) }),
        (error: unknown) => error instanceof Error && error.message === "NEXT_NOT_FOUND",
      );
    });

    await t.test("signed-in non-owner can view a public Hearth without receiving owner_wallet", async () => {
      Object.assign(globalThis, {
        __settingsTestHearth: baseHearth({ metadata: { review: "approved" } }),
        __settingsTestViewer: { fid: 7, address: null },
      });
      const element = await HearthSettingsPage({ params: Promise.resolve({ slug: "sparkz" }) });
      assert.equal(JSON.stringify(element).includes(OWNER_WALLET), false);
      assert.match(renderToStaticMarkup(element), /Only Sparkz&#x27;s owner can manage it/);
    });

    await t.test("owner receives the settings forms", async () => {
      Object.assign(globalThis, {
        __settingsTestHearth: baseHearth({ metadata: { review: "pending" } }),
        __settingsTestViewer: { fid: 42, address: null },
      });
      const element = await HearthSettingsPage({ params: Promise.resolve({ slug: "sparkz" }) });
      const markup = renderToStaticMarkup(element);
      assert.match(markup, /data-component="EditHearthForm"/);
      assert.match(markup, /data-component="VisibilitySettings"/);
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
    delete (globalThis as { __settingsTestHearth?: unknown }).__settingsTestHearth;
    delete (globalThis as { __settingsTestViewer?: unknown }).__settingsTestViewer;
  }
});

function baseHearth(overrides: Record<string, unknown> = {}) {
  return {
    id: "hearth-1",
    slug: "sparkz",
    name: "Sparkz",
    bio: null,
    status: "active",
    owner_fid: 42,
    owner_wallet: OWNER_WALLET,
    metadata: { review: "pending" },
    economic_config: {},
    ...overrides,
  };
}
