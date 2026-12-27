import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the Manage link on a Hearth page is only for someone who can manage it", () => {
  assert.match(read("./c/[slug]/page.tsx"), /\{canManage && \(\s*<Link\s+href=\{`\/c\/\$\{hearth\.slug\}\/settings`\}/);
});

test("the home counter says Hearths, which is what it counts", () => {
  assert.match(read("./_components/ActivityStrip.tsx"), /n=\{data\.stats\.sparks\} label="Hearths"/);
});

test("New Hearth gives a visitor the waitlist and an admin the form", () => {
  assert.match(read("./start/page.tsx"), /admin \? \([\s\S]*<StartForm \/>[\s\S]*\) : \([\s\S]*<JoinForm interest="hearth" \/>/);
});

test("New Hearth gives a visitor one next step, the waitlist", () => {
  assert.doesNotMatch(read("./start/page.tsx"), /href="\/support"/);
});

test("Explore says how many Hearths sit inside the ones it lists", () => {
  assert.match(read("./explore/ExploreClient.tsx"), /plus \$\{insideCount\} inside other Hearths/);
});
