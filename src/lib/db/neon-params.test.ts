import { test } from "node:test";
import assert from "node:assert/strict";
import { neonConfig } from "@neondatabase/serverless";
import { neonExec } from "./neon";
import { createQueryClient } from "./query";

// Runs the real builder and the real Neon driver, with fetch replaced, to see the exact
// parameters the driver sends to Postgres. No network and no database.
test("the Neon driver receives an array column value as a Postgres array literal", async () => {
  const sent: { query: string; params: unknown[] }[] = [];
  const original = neonConfig.fetchFunction;
  neonConfig.fetchFunction = async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    const body = JSON.stringify({ command: "INSERT", fields: [], rows: [], rowCount: 1, rowAsArray: false });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const db = createQueryClient(neonExec("postgresql://u:p@ep-test-123.us-east-1.aws.neon.tech/db"));
    const res = await db
      .from("contribution_records")
      .insert({ repo: "o/r", closed_issue_numbers: [45, 46], metadata: { a: [1] } });
    assert.equal(res.error, null);
    await db.from("contribution_records").insert({ repo: "o/r", closed_issue_numbers: [] });
  } finally {
    neonConfig.fetchFunction = original;
  }
  // A Postgres array literal starts with "{"; quoted elements are valid for integer[].
  // JSON text such as "[45,46]" is not an array literal.
  assert.deepEqual(sent[0].params, ["o/r", '{"45","46"}', '{"a":[1]}']);
  assert.deepEqual(sent[1].params, ["o/r", "{}"]);
});
