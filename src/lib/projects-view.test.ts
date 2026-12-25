import { test } from "node:test";
import assert from "node:assert/strict";
import { PROJECTS_VIEW_BOOT, PROJECTS_VIEW_KEY, parseProjectsView } from "./projects-view";

test("only the exact word cards means cards, everything else is the list", () => {
  assert.equal(parseProjectsView("cards"), "cards");
  for (const raw of ["list", "", null, undefined, "Cards", " cards", "{}", "true", 1, {}]) {
    assert.equal(parseProjectsView(raw), "list");
  }
});

// Runs the inline script the way the browser does, with a stand-in page and memory.
function boot(getItem: (key: string) => string | null): string {
  const el = { view: "list", setAttribute(_: string, v: string) { this.view = v; } };
  const run = new Function("localStorage", "document", PROJECTS_VIEW_BOOT);
  run({ getItem }, { currentScript: { parentElement: el } });
  return el.view;
}

test("the inline script shows cards only to a visitor who chose cards", () => {
  assert.equal(boot((k) => (k === PROJECTS_VIEW_KEY ? "cards" : null)), "cards");
  assert.equal(boot(() => null), "list");
  assert.equal(boot(() => "list"), "list");
  assert.equal(boot(() => "<script>rubbish"), "list");
});

test("a blocked memory leaves the list and does not throw", () => {
  assert.equal(
    boot(() => {
      throw new Error("blocked");
    }),
    "list",
  );
});
