import { test } from "node:test";
import assert from "node:assert/strict";
import { readBounty } from "./client";
import { CLAIMS_CAP } from "./abi";

const ZERO = "0x0000000000000000000000000000000000000000";
const ISSUER = "0x7234c36a00000000000000000000000000e9af00";
const ENTRANT = "0xAbCd000000000000000000000000000000000001";

type Call = { functionName: string; args: readonly bigint[] };

// A fake Base client for one bounty with `count` claims. Claim ids are 1000 + index, so a
// claim id can never be mistaken for its index. `calls` records every multicall.
function fakeClient(bountyId: bigint, count: number, opts: { hole?: number; failClaims?: boolean; rpcDown?: boolean } = {}) {
  const calls: Call[][] = [];
  return {
    calls,
    async readContract({ functionName }: { functionName: string }) {
      switch (functionName) {
        case "getBountiesLength": return bountyId + 10n;
        case "bounties": return [bountyId, ISSUER, "Logo", "desc", 1n, ZERO, 1_764_000_000n, 0n];
        case "bountyCurrentVotingClaim": return 0n;
        case "bountyVotingTracker": return [0n, 0n, 0n];
        case "getParticipantsPaged": return [[ISSUER], [1n]];
        default: throw new Error(`unexpected read ${functionName}`);
      }
    },
    async multicall({ contracts, allowFailure }: { contracts: Call[]; allowFailure: boolean }) {
      if (opts.rpcDown) throw new Error("rate limited");
      calls.push(contracts);
      return contracts.map((c) => {
        if (c.functionName === "bountyClaims") {
          const i = Number(c.args[1]);
          return i < count && i !== opts.hole ? { status: "success", result: BigInt(1000 + i) } : { status: "failure", error: new Error("out of bounds") };
        }
        if (opts.failClaims) throw new Error("claims read failed");
        const id = c.args[0];
        const row = [id, ENTRANT, bountyId, ISSUER, `entry ${id}`, "", 1_764_000_000n + id, id === 1003n];
        return allowFailure ? { status: "success", result: row } : row;
      });
    },
  };
}

test("a bounty with 62 claims shows all 62, newest first, not just 10", async () => {
  const client = fakeClient(7001n, 62);
  const b = await readBounty(7001n, client as never);
  assert.ok(b);
  assert.equal(b.claims.length, 62);
  assert.equal(b.claims[0].id, "1061", "newest first");
  assert.equal(b.claims[61].id, "1000", "the first claim ever made is reachable");
  assert.equal(b.claims.find((c) => c.accepted)?.id, "1003", "an old accepted claim is not lost");
  assert.equal(b.claims[0].issuer, ENTRANT.toLowerCase());
  // One call for the indexes, two for the 62 claims (50 + 12).
  assert.deepEqual(client.calls.map((c) => [c[0].functionName, c.length]), [["bountyClaims", 100], ["claims", 50], ["claims", 12]]);
});

test("no claims is an empty list, and 100 claims asks for a second batch of indexes", async () => {
  assert.deepEqual((await readBounty(7002n, fakeClient(7002n, 0) as never))?.claims, []);
  const client = fakeClient(7003n, 100);
  assert.equal((await readBounty(7003n, client as never))?.claims.length, 100);
  assert.equal(client.calls.filter((c) => c[0].functionName === "bountyClaims").length, 2);
});

test("reading stops at the cap", async () => {
  const b = await readBounty(7004n, fakeClient(7004n, CLAIMS_CAP + 40) as never);
  assert.equal(b?.claims.length, CLAIMS_CAP);
});

test("an RPC failure is an error, never a shorter list", async () => {
  await assert.rejects(readBounty(7005n, fakeClient(7005n, 62, { rpcDown: true }) as never));
  await assert.rejects(readBounty(7006n, fakeClient(7006n, 62, { failClaims: true }) as never));
});

test("an index that fails before a later one succeeds is refused, not read as the end", async () => {
  await assert.rejects(readBounty(7007n, fakeClient(7007n, 62, { hole: 30 }) as never), /out of order/);
});
