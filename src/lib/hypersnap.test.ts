import { test } from "node:test";
import assert from "node:assert/strict";
import { parseProfile, parseEthVerifications, parseCast, parseInfo, toIso, nodeUrl, getNodeInfo, getFidByName, getVerifiedEthAddresses, DEFAULT_NODE_URL, NODE_TIMEOUT_MS, getProfile, fallbackUrl, DEFAULT_FALLBACK_URL } from "./hypersnap";

const msg = (type: string, value: string) => ({
  hash: "0x1",
  data: { type: "MESSAGE_TYPE_USER_DATA_ADD", fid: 19640, timestamp: 1, network: "FARCASTER_NETWORK_MAINNET", userDataBody: { type, value } },
});

test("a profile is read from the node's userData messages, unknown fields ignored", () => {
  const p = parseProfile(19640, [
    msg("USER_DATA_TYPE_USERNAME", "zaal"),
    msg("USER_DATA_TYPE_DISPLAY", "Zaal"),
    msg("USER_DATA_TYPE_PFP", "https://imagedelivery.net/x/pfp.png"),
    msg("USER_DATA_TYPE_BIO", "Founder of the zao"),
    msg("USER_DATA_TYPE_URL", "https://thezao.com/nexus"),
    msg("USER_DATA_TYPE_TWITTER", "bettercallzaal"),
    msg("USER_DATA_PRIMARY_ADDRESS_ETHEREUM", "0xb79cdAbF6f2fB8Fea70C2e515AEC35E827bF7932"),
    msg("USER_DATA_TYPE_LOCATION", "geo:44.54,-68.43"),
    msg("USER_DATA_TYPE_BANNER", "https://imagedelivery.net/x/banner.png"),
  ]);
  assert.equal(p.fid, 19640);
  assert.equal(p.username, "zaal");
  assert.equal(p.display, "Zaal");
  assert.equal(p.pfp, "https://imagedelivery.net/x/pfp.png");
  assert.equal(p.bio, "Founder of the zao");
  assert.equal(p.url, "https://thezao.com/nexus");
  assert.equal(p.twitter, "bettercallzaal");
  assert.equal(p.address, "0xb79cdAbF6f2fB8Fea70C2e515AEC35E827bF7932");
});

test("a pfp or url that is not http is dropped, empty values stay null", () => {
  const p = parseProfile(1, [msg("USER_DATA_TYPE_PFP", "javascript:alert(1)"), msg("USER_DATA_TYPE_URL", "  "), msg("USER_DATA_TYPE_DISPLAY", " ")]);
  assert.equal(p.pfp, null);
  assert.equal(p.url, null);
  assert.equal(p.display, null);
});

test("a cast keeps its text, channel, embeds and a real time", () => {
  const c = parseCast({
    hash: "0x2fe8",
    data: {
      type: "MESSAGE_TYPE_CAST_ADD", fid: 19640, timestamp: 185024768, network: "FARCASTER_NETWORK_MAINNET",
      castAddBody: { text: "zm", parentUrl: "https://warpcast.com/~/channel/zao", parentCastId: null, embeds: [{ url: "https://media.firefly.land/a.png" }, { castId: { fid: 1, hash: "0x9" } }] },
    },
  });
  assert.ok(c);
  assert.equal(c.text, "zm");
  assert.equal(c.parentUrl, "https://warpcast.com/~/channel/zao");
  assert.deepEqual(c.embeds, ["https://media.firefly.land/a.png"]);
  assert.equal(c.at, toIso(185024768));
  assert.equal(c.at.slice(0, 4), "2026");
});

test("a message that is not a cast add is skipped", () => {
  assert.equal(parseCast({ hash: "0x1", data: { type: "MESSAGE_TYPE_CAST_REMOVE", fid: 1, timestamp: 1, network: "x", castAddBody: { text: "" } } }), null);
});

test("node info reads version, counts and shard heights", () => {
  const i = parseInfo({ version: "0.17.5", dbStats: { numMessages: 914514523, numFidRegistrations: 3358375 }, shardInfos: [{ shardId: 0, maxHeight: 50482554, blockDelay: 0 }, { shardId: 1, maxHeight: 51166819 }] });
  assert.equal(i.version, "0.17.5");
  assert.equal(i.messages, 914514523);
  assert.equal(i.fids, 3358375);
  assert.deepEqual(i.shards, [{ id: 0, height: 50482554, delay: 0 }, { id: 1, height: 51166819, delay: 0 }]);
});

test("the node URL comes from HYPERSNAP_NODE_URL, trailing slash dropped, else the public node", () => {
  const before = process.env.HYPERSNAP_NODE_URL;
  process.env.HYPERSNAP_NODE_URL = "https://node.example.org/";
  assert.equal(nodeUrl(), "https://node.example.org");
  process.env.HYPERSNAP_NODE_URL = "";
  assert.equal(nodeUrl(), DEFAULT_NODE_URL);
  if (before === undefined) delete process.env.HYPERSNAP_NODE_URL; else process.env.HYPERSNAP_NODE_URL = before;
});

// The node is a third party's box: a read that never answers must come back null in time.
const withFetch = async (impl: typeof fetch, run: () => Promise<void>) => {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  try { await run(); } finally { globalThis.fetch = real; }
};

test("a node that never answers returns null inside the timeout, and the request carries an abort signal", async () => {
  let signal: AbortSignal | null | undefined;
  // AbortSignal.timeout's timer does not hold the event loop open, so a fetch that never
  // settles would let node:test see an empty loop and cancel the test before the abort fires.
  // A plain timer keeps the loop alive until the abort, and is cleared as soon as it lands.
  const hang: typeof fetch = (_u, init) => new Promise((_resolve, reject) => {
    signal = init?.signal;
    const keepAlive = setTimeout(() => reject(new Error("the abort never fired")), NODE_TIMEOUT_MS + 5000);
    init?.signal?.addEventListener("abort", () => { clearTimeout(keepAlive); reject(init.signal?.reason ?? new Error("aborted")); });
  });
  await withFetch(hang, async () => {
    const t0 = Date.now();
    assert.equal(await getNodeInfo(), null);
    assert.ok(Date.now() - t0 < NODE_TIMEOUT_MS + 1500, "came back soon after the timeout");
    assert.ok(signal instanceof AbortSignal, "fetch was given an abort signal");
  });
});

test("a name resolves to a native fid sent as a string, an ordinary fid as a number, and an unsafe one to null", async () => {
  const answer = (fid: unknown): typeof fetch => async () => new Response(JSON.stringify({ fid }), { status: 200, headers: { "content-type": "application/json" } });
  await withFetch(answer("4294967297"), async () => assert.equal(await getFidByName("native-one"), 4294967297));
  await withFetch(answer(19640), async () => assert.equal(await getFidByName("@Zaal"), 19640));
  await withFetch(answer("99999999999999999999"), async () => assert.equal(await getFidByName("huge"), null));
  await withFetch(answer(undefined), async () => assert.equal(await getFidByName("nobody"), null));
  assert.equal(await getFidByName("Not A Name!"), null, "a bad name never reaches the node");
});

test("parseEthVerifications keeps Ethereum addresses only, lowercased", () => {
  const v = (body: Record<string, unknown>) => ({ hash: "0x", data: { type: "MESSAGE_TYPE_VERIFICATION_ADD_ETH_ADDRESS", fid: 1, timestamp: 1, network: "x", ...body } });
  const out = parseEthVerifications([
    v({ verificationAddAddressBody: { address: "0xAbCdEf0000000000000000000000000000000001", protocol: "PROTOCOL_ETHEREUM" } }),
    v({ verificationAddAddressBody: { address: "So1anaAddressNotEth", protocol: "PROTOCOL_SOLANA" } }),
    v({ verificationAddAddressBody: { address: "0x123", protocol: "PROTOCOL_ETHEREUM" } }),
    v({ verificationAddEthAddressBody: { address: "0x00000000000000000000000000000000000000AA" } }),
  ]);
  assert.deepEqual(out, ["0xabcdef0000000000000000000000000000000001", "0x00000000000000000000000000000000000000aa"]);
});

test("getVerifiedEthAddresses reads verified Ethereum addresses without the primary profile address", async () => {
  const requested: string[] = [];
  const fake: typeof fetch = async (input) => {
    const url = new URL(String(input));
    requested.push(url.pathname);
    return new Response(JSON.stringify({ messages: [
      { hash: "0x1", data: { type: "MESSAGE_TYPE_VERIFICATION_ADD_ETH_ADDRESS", fid: 7, timestamp: 1, network: "x", verificationAddEthAddressBody: { address: "0xabcdef0000000000000000000000000000000001" } } },
    ] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await withFetch(fake, async () => {
    assert.deepEqual(await getVerifiedEthAddresses(7), ["0xabcdef0000000000000000000000000000000001"]);
  });
  assert.deepEqual(requested, ["/v1/verificationsByFid"]);
});

// ZAOresearch 2781: haatz stopped adding new FIDs after ~19 Nov 2026, so a newer account
// reads as empty there. The profile read then asks Farcaster's own node.
test("an account the first node has nothing for is read from the fallback node", async () => {
  const hosts: string[] = [];
  const byHost: typeof fetch = async (u) => {
    const url = new URL(String(u));
    hosts.push(url.host);
    const messages = url.host.startsWith("snap.farcaster.xyz") ? [msg("USER_DATA_TYPE_USERNAME", "newcomer")] : [];
    return new Response(JSON.stringify({ messages }), { status: 200 });
  };
  await withFetch(byHost, async () => {
    const p = await getProfile(3359900);
    assert.equal(p?.username, "newcomer");
  });
  assert.deepEqual(hosts, ["haatz.quilibrium.com", "snap.farcaster.xyz:3381"]);
});

test("an account the first node knows never touches the fallback", async () => {
  const hosts: string[] = [];
  const first: typeof fetch = async (u) => {
    hosts.push(new URL(String(u)).host);
    return new Response(JSON.stringify({ messages: [msg("USER_DATA_TYPE_USERNAME", "zaal")] }), { status: 200 });
  };
  await withFetch(first, async () => assert.equal((await getProfile(19640))?.username, "zaal"));
  assert.deepEqual(hosts, ["haatz.quilibrium.com"]);
});

test("the fallback node can be turned off, and is never the same node twice", () => {
  const keep = { node: process.env.HYPERSNAP_NODE_URL, fb: process.env.HYPERSNAP_FALLBACK_URL };
  try {
    delete process.env.HYPERSNAP_NODE_URL;
    delete process.env.HYPERSNAP_FALLBACK_URL;
    assert.equal(fallbackUrl(), DEFAULT_FALLBACK_URL);
    process.env.HYPERSNAP_FALLBACK_URL = "off";
    assert.equal(fallbackUrl(), null);
    process.env.HYPERSNAP_FALLBACK_URL = DEFAULT_NODE_URL;
    assert.equal(fallbackUrl(), null);
  } finally {
    if (keep.node === undefined) delete process.env.HYPERSNAP_NODE_URL; else process.env.HYPERSNAP_NODE_URL = keep.node;
    if (keep.fb === undefined) delete process.env.HYPERSNAP_FALLBACK_URL; else process.env.HYPERSNAP_FALLBACK_URL = keep.fb;
  }
});

test("usernameOwner: free only when every node says NotFound", async () => {
  const { usernameOwner } = await import("./hypersnap");
  const notFound = () => new Response('{"error_detail":"status: NotFound"}', { status: 400 });
  const answers = (first: () => Response, second: () => Response) => {
    let calls = 0;
    return (async () => (calls++ === 0 ? first() : second())) as typeof fetch;
  };
  const real = globalThis.fetch;
  const saved = process.env.HYPERSNAP_FALLBACK_URL;
  delete process.env.HYPERSNAP_FALLBACK_URL;
  const down = () => { throw new Error("down"); };
  const broken = () => new Response("oops", { status: 500 });
  const empty = () => new Response("{}", { status: 200 });
  const owned = () => new Response('{"fid":"4294967297"}', { status: 200 });
  const cases: [() => Response, () => Response, number | string][] = [
    [notFound, notFound, "free"],
    [notFound, owned, 4294967297],
    [down, owned, 4294967297],
    [notFound, broken, "unknown"],
    [down, notFound, "unknown"],
    [notFound, empty, "unknown"],
    [() => new Response("bad request", { status: 400 }), notFound, "unknown"],
  ];
  try {
    for (const [i, [first, second, want]] of cases.entries()) {
      globalThis.fetch = answers(first, second);
      assert.equal(await usernameOwner("someone"), want, `case ${i}`);
    }
  } finally {
    globalThis.fetch = real;
    if (saved !== undefined) process.env.HYPERSNAP_FALLBACK_URL = saved;
  }
});
