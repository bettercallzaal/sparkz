import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { joinTeamSchema } from "@/lib/validation/schemas";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// Zaal, 2026-11-19: Hearth creation stays allowlist-only, but people can apply to the
// Sparkz team. Applications are team_signups rows with source "apply".
const base = { slug: "sparkz", name: "Ada", wallet: "0x" + "a".repeat(40) };
const HEARTH = "11111111-1111-4111-8111-111111111111";
let tables: FakeTables;

function teamTestClient(testTables: FakeTables) {
  const client = fakeClient(testTables);
  return {
    ...client,
    from(table: string) {
      const query = client.from(table);
      let wrapped: typeof query;
      wrapped = new Proxy(query, {
        get(target, property) {
          if (property === "gte") return () => wrapped;
          const value = Reflect.get(target, property, target);
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            const result = Reflect.apply(value, target, args);
            return result === target ? wrapped : result;
          };
        },
      });
      return wrapped;
    },
  } as ReturnType<typeof fakeClient>;
}

test("the team schema takes source apply and zao, and nothing else", () => {
  assert.equal(joinTeamSchema.safeParse({ ...base, source: "apply" }).success, true);
  assert.equal(joinTeamSchema.safeParse({ ...base, source: "zao" }).success, true);
  assert.equal(joinTeamSchema.safeParse(base).success, true);
  assert.equal(joinTeamSchema.safeParse({ ...base, source: "admin" }).success, false);
});

test("reading the team list needs an admin; signed out gets 401 before any database call", async () => {
  const { GET } = await import("./route");
  const res = await GET(new NextRequest("https://trysparkz.com/api/team?source=apply"));
  assert.equal(res.status, 401);
});

test("pending and blocked Hearths cannot be joined, while public Hearths can", async () => {
  tables = {
    hearths: [{ id: HEARTH, slug: "sparkz", metadata: { review: "pending" }, owner_fid: 42, owner_wallet: null }],
    team_signups: [],
  };
  setServiceClientForTests(teamTestClient(tables));
  const { POST } = await import("./route");
  const request = () => new NextRequest("https://trysparkz.com/api/team", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" },
    body: JSON.stringify(base),
  });
  for (const review of ["pending", "rejected"]) {
    tables.hearths[0].metadata = { review };
    const res = await POST(request());
    assert.equal(res.status, 400, `${review} Hearth`);
  }
  tables.hearths[0].metadata = { review: "approved" };
  const res = await POST(request());
  assert.equal(res.status, 201);
  assert.equal(tables.team_signups.length, 1);
});
