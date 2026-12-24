import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { loadPublicHearthsResult } from "@/lib/public-hearths";

// The public Hearth list and the Explore loader must hand a visitor only the public
// projection: no owner_wallet, no private metadata key, and only the named economic_config keys.
const WALLET = "0x" + "ab".repeat(20);
const LOCK_WALLET = "0x" + "cd".repeat(20);
let tables: FakeTables;

beforeEach(() => {
  tables = {
    hearths: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        slug: "sparkz",
        name: "Sparkz",
        type: "creator",
        status: "spark",
        bio: null,
        owner_fid: 42,
        owner_wallet: WALLET,
        parent_hearth_id: null,
        metadata: { review: "approved", owner_email: "private@example.com" },
        economic_config: {
          token_address: "0xdef",
          pending_deploy_tx: "0xpending",
          token_launch_lock_by: LOCK_WALLET,
        },
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
    ],
    user_blocks: [],
  };
  setServiceClientForTests(fakeClient(tables));
});

function leaks(text: string) {
  for (const secret of [WALLET, LOCK_WALLET, "0xpending", "private@example.com"]) {
    assert.equal(text.includes(secret), false, `${secret} reached a public viewer`);
  }
}

test("/api/capsules public list: no wallet, no private metadata, no launch state", async () => {
  const { GET } = await import("./route");
  const res = await GET(new NextRequest("https://trysparkz.com/api/capsules", { method: "GET" }));
  const text = JSON.stringify(await res.json());
  leaks(text);
  assert.match(text, /0xdef/);
});

test("public Hearth loader: no wallet, no private metadata, no launch state", async () => {
  const result = await loadPublicHearthsResult();
  assert.equal(result.status, "ok");
  const text = JSON.stringify(result);
  leaks(text);
  assert.match(text, /0xdef/);
});
