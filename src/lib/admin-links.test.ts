import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ADMIN_LINKS } from "./admin-links";

const EXPECTED_HREFS = [
  "/admin/pending",
  "/admin/settings",
  "/admin/settings",
  "/admin/team",
  "/admin/hearths",
  "/admin/new",
  "/admin/add-repo",
  "/admin/empire",
  "/audit",
];

test("admin links match the expected destinations and resolve to pages", () => {
  const hrefs = ADMIN_LINKS.map((link) => link.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.deepEqual([...hrefs].sort(), [...EXPECTED_HREFS].sort());

  for (const link of ADMIN_LINKS) {
    assert.ok(link.href.startsWith("/admin") || link.href === "/audit");
    assert.ok(link.label.trim().length > 0);
    assert.ok(link.desc.trim().length > 0);

    const page = link.href === "/"
      ? "../app/page.tsx"
      : `../app${link.href}/page.tsx`;
    assert.ok(existsSync(fileURLToPath(new URL(page, import.meta.url))), `${link.href} resolves to a page`);
  }
});
