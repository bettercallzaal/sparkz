import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { blockedOwners } from "./blocks-server";

afterEach(() => setServiceClientForTests(null));

test("strict blocked-owner reads surface database failures for pages that must not leak blocked owners", async () => {
  setServiceClientForTests({
    from: () => ({
      select: () => ({
        eq: () => ({ limit: async () => ({ data: null, error: new Error("read failed") }) }),
      }),
    }),
  });

  await assert.rejects(
    blockedOwners({ fid: 42 } as Parameters<typeof blockedOwners>[0], { throwOnError: true }),
    /Could not load blocked owners/,
  );
});
