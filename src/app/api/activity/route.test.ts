import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { GET } from "./route";

// ORD-1710: the public feed shows a backer's public label, never the stored backer id.
const WALLET = "0x" + "cd".repeat(20);

afterEach(() => setServiceClientForTests(null));

test("feed: a private backer shows as user #N and no backer id leaves the server", async () => {
  setServiceClientForTests(
    fakeClient({
      hearths: [{ id: "h1", slug: "h", name: "H", created_at: "2026-01-01T00:00:00Z", owner_fid: 1 }],
      hearth_backers: [
        { hearth_id: "h1", backer_id: "fid:987654", kind: "boost", created_at: "2026-01-03T00:00:00Z" },
        { hearth_id: "h1", backer_id: WALLET, kind: "boost", created_at: "2026-01-02T00:00:00Z" },
      ],
      backer_privacy: [{ backer_id: "fid:987654", private: true, public_number: 12 }],
      account_identities: [],
      meme_receipts: [],
      user_blocks: [],
    }),
  );
  const res = await GET(new NextRequest("https://trysparkz.com/api/activity"));
  assert.equal(res.status, 200);
  const { data } = await res.json();
  const labels = data.events.filter((e: { kind: string }) => e.kind === "boost").map((e: { label: string }) => e.label);
  assert.deepEqual(labels, ["user #12 backed H", "a supporter backed H"]);
  const out = JSON.stringify(data);
  assert.equal(out.includes("987654") || out.includes(WALLET), false);
});
