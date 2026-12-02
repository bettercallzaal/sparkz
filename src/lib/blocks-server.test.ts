import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { blockedOwners } from "./blocks-server";

afterEach(() => setServiceClientForTests(null));

test("strict blocked-owner reads surface database failures for pages that must not leak blocked owners", async () => {
  setServiceClientForTests({
    from: () => ({
      select: () => ({
        eq: () => ({ order: () => ({ range: async () => ({ data: null, error: new Error("read failed") }) }) }),
      }),
    }),
  });

  await assert.rejects(
    blockedOwners({ fid: 42 } as Parameters<typeof blockedOwners>[0], { throwOnError: true }),
    /Could not load blocked owners/,
  );
});

test("strict blocked-owner reads paginate beyond the first 500 identities", async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({ blocked_id: `fid:${index + 1}` }));
  const ranges: number[][] = [];
  setServiceClientForTests({
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            range: async (from: number, to: number) => {
              ranges.push([from, to]);
              return { data: rows.slice(from, to + 1), error: null };
            },
          }),
        }),
      }),
    }),
  });

  const blocked = await blockedOwners({ fid: 42 } as Parameters<typeof blockedOwners>[0], { throwOnError: true });
  assert.equal(blocked.size, 501);
  assert.equal(blocked.has("fid:501"), true);
  assert.deepEqual(ranges, [[0, 499], [500, 999]]);
});
