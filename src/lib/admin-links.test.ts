import test from "node:test";
import assert from "node:assert/strict";
import { ADMIN_LINKS } from "./admin-links";

test("admin links have unique valid hrefs and non-empty copy", () => {
  const hrefs = ADMIN_LINKS.map((link) => link.href);
  assert.equal(new Set(hrefs).size, hrefs.length);

  for (const link of ADMIN_LINKS) {
    assert.ok(link.href.startsWith("/admin") || link.href === "/audit");
    assert.ok(link.label.trim().length > 0);
    assert.ok(link.desc.trim().length > 0);
  }
});
