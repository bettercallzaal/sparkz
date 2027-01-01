import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintAddressSession, mintAccountSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { setFakeMaxRows, type FakeTables } from "@/lib/db/fake-client";
import { fakeClientWithEventTickets } from "@/lib/db/fake-event-tickets";
import { CLAIM_LIMIT, CLAIM_NETWORK_LIMIT, doorListCsv } from "@/lib/event-tickets";
import { resetMemoryLimits } from "@/lib/memory-limit";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OWNER = 4242;
const day = 24 * 3600 * 1000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.RATE_LIMIT_SALT = "test-rate-limit-salt";
  setFakeMaxRows(null);
  resetMemoryLimits();
  tables = {
    hearths: [
      { id: HEARTH, slug: "h", name: "H", metadata: null, owner_fid: OWNER, owner_wallet: null },
      { id: OTHER, slug: "o", name: "O", metadata: null, owner_fid: 777, owner_wallet: null },
    ],
    hearth_events: [],
    event_tickets: [],
  };
  setServiceClientForTests(fakeClientWithEventTickets(tables));
});

const HEADERS = { "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" };
function req(path: string, opts: { body?: unknown; cookie?: string | null; headers?: Record<string, string> } = {}) {
  const h = new Headers({ ...HEADERS, ...opts.headers });
  if (opts.cookie) h.set("cookie", `${SESSION_COOKIE}=${opts.cookie}`);
  return new NextRequest(`https://trysparkz.com${path}`, opts.body === undefined ? { headers: h } : { method: "POST", headers: h, body: JSON.stringify(opts.body) });
}
type Opts = { cookie?: string | null; headers?: Record<string, string> };
const create = async (body: unknown, o: Opts = {}) => (await import("../hearth-events/route")).POST(req("/api/hearth-events", { body, ...o }));
const events = async (cookie?: string | null) => (await import("../hearth-events/route")).GET(req(`/api/hearth-events?hearth_id=${HEARTH}`, { cookie }));
const claim = async (body: unknown, o: Opts = {}) => (await import("./route")).POST(req("/api/event-tickets", { body, ...o }));
const checkIn = async (body: unknown, o: Opts = {}) => (await import("./check-in/route")).POST(req("/api/event-tickets/check-in", { body, ...o }));
const cancel = async (body: unknown, o: Opts = {}) => (await import("../hearth-events/cancel/route")).POST(req("/api/hearth-events/cancel", { body, ...o }));
const list = async (id: string, cookie?: string | null) => (await import("./list/route")).GET(req(`/api/event-tickets/list?event_id=${id}`, { cookie }));
const owner = () => mintSession(OWNER);
const eventBody = (over: Record<string, unknown> = {}) => ({ hearth_id: HEARTH, name: "Team test", place: "Online", starts_at: at(day), ends_at: at(2 * day), capacity: 2, ...over });
async function makeEvent(over: Record<string, unknown> = {}): Promise<string> {
  const r = await create(eventBody(over), { cookie: owner() });
  assert.equal(r.status, 201);
  return (await r.json()).data.event_id;
}
async function makeTicket(eventId: string, fid = 10, name = "Ada"): Promise<string> {
  const r = await claim({ event_id: eventId, door_name: name }, { cookie: mintSession(fid) });
  assert.equal(r.status, 201);
  return (await r.json()).data.ticket_id;
}

test("only the Hearth's owner sets up an event", async () => {
  assert.equal((await create(eventBody())).status, 401);
  assert.equal((await create(eventBody(), { cookie: mintSession(10) })).status, 403);
  assert.equal((await create(eventBody({ hearth_id: OTHER }), { cookie: owner() })).status, 403);
  assert.equal(tables.hearth_events.length, 0);
  await makeEvent();
  assert.equal(tables.hearth_events[0].created_by, `fid:${OWNER}`);
});

test("an event needs sane times, seats and a hat together with its chain", async () => {
  const bad = [{ ends_at: at(day / 2) }, { starts_at: at(-2 * day), ends_at: at(-day) }, { capacity: 0 }, { capacity: 5001 }, { hat_id: "12" }, { hat_chain_id: 10 }, { hat_id: "12", hat_chain_id: 2147483648 }, { created_by: "fid:1" }];
  for (const over of bad) assert.equal((await create(eventBody(over), { cookie: owner() })).status, 400, JSON.stringify(over));
  assert.equal(tables.hearth_events.length, 0);
  await makeEvent({ hat_id: "12", hat_chain_id: 10 });
});

test("every write refuses another site", async () => {
  const id = await makeEvent();
  const ticket = await makeTicket(id);
  const evil = { cookie: owner(), headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } };
  assert.equal((await create(eventBody(), evil)).status, 403);
  assert.equal((await claim({ event_id: id, door_name: "X" }, evil)).status, 403);
  assert.equal((await checkIn({ event_id: id, ticket_id: ticket }, evil)).status, 403);
  assert.equal((await cancel({ event_id: id }, evil)).status, 403);
  assert.equal(tables.hearth_events[0].cancelled_at, null);
  assert.equal(tables.event_tickets[0].checked_in_at, null);
});

test("claiming: sign in first, any sign-in works, one each, and never more than the seats", async () => {
  const id = await makeEvent();
  assert.equal((await claim({ event_id: id, door_name: "Ada" })).status, 401);
  const first = await makeTicket(id);
  const again = await claim({ event_id: id, door_name: "Ada" }, { cookie: mintSession(10) });
  assert.equal(again.status, 200);
  assert.deepEqual((await again.json()).data, { ticket_id: first, already: true });
  const acct = await claim({ event_id: id, door_name: "Ben" }, { cookie: mintAccountSession({ accountId: "33333333-3333-4333-8333-333333333333", fid: null, address: null }) });
  assert.equal(acct.status, 201);
  const third = await claim({ event_id: id, door_name: "Cam" }, { cookie: mintAddressSession("0x" + "a".repeat(40)) });
  assert.equal(third.status, 409);
  assert.equal(tables.event_tickets.length, 2);
});

test("the holder comes from the session, never from the body", async () => {
  const id = await makeEvent();
  assert.equal((await claim({ event_id: id, door_name: "Ada", holder_id: "fid:1" }, { cookie: mintSession(10) })).status, 400);
  await makeTicket(id);
  assert.equal(tables.event_tickets[0].holder_id, "fid:10");
});

test("a cancelled or finished event gives no tickets and is not listed", async () => {
  const id = await makeEvent();
  tables.hearth_events[0].cancelled_at = at(0);
  assert.equal((await claim({ event_id: id, door_name: "Ada" }, { cookie: mintSession(10) })).status, 409);
  assert.equal((await (await events()).json()).data.events.length, 0);
  Object.assign(tables.hearth_events[0], { cancelled_at: null, ends_at: at(-1000) });
  assert.equal((await claim({ event_id: id, door_name: "Ada" }, { cookie: mintSession(10) })).status, 409);
  assert.equal((await (await events()).json()).data.events.length, 0);
});

test("the public list shows seats left and no names or holders", async () => {
  const id = await makeEvent();
  await makeTicket(id, 10, "Secret Name");
  const text = await (await events()).text();
  assert.equal(JSON.parse(text).data.events[0].left, 1);
  assert.ok(!text.includes("Secret Name") && !text.includes("fid:"));
});

test("check in: owner only, first scan in, second scan says used", async () => {
  const id = await makeEvent();
  const ticket = await makeTicket(id);
  assert.equal((await checkIn({ event_id: id, ticket_id: ticket })).status, 401);
  assert.equal((await checkIn({ event_id: id, ticket_id: ticket }, { cookie: mintSession(10) })).status, 403); // the holder cannot let themselves in
  assert.equal((await checkIn({ event_id: id, ticket_id: ticket }, { cookie: mintSession(777) })).status, 403); // another Hearth's owner
  assert.equal(tables.event_tickets[0].checked_in_at, null);
  const one = (await (await checkIn({ event_id: id, ticket_id: ticket }, { cookie: owner() })).json()).data;
  assert.equal(one.checked_in, true);
  assert.equal(one.door_name, "Ada");
  const two = (await (await checkIn({ event_id: id, ticket_id: ticket }, { cookie: owner() })).json()).data;
  assert.equal(two.checked_in, false);
  assert.equal(two.checked_in_at, one.checked_in_at);
  assert.equal((await checkIn({ event_id: id, ticket_id: OTHER }, { cookie: owner() })).status, 400);
});

test("the door list is for the owner only, complete past the row cap, and not cached", async () => {
  const id = await makeEvent({ capacity: 9 });
  for (let i = 0; i < 7; i++) await makeTicket(id, 100 + i, `Guest ${i}`);
  assert.equal((await list(id)).status, 401);
  assert.equal((await list(id, mintSession(10))).status, 403);
  setFakeMaxRows(3);
  const r = await list(id, owner());
  assert.equal(r.headers.get("cache-control"), "no-store");
  const lines = (await r.text()).trim().split("\r\n");
  assert.equal(lines.length, 8);
});

test("a Sparkz admin can run any Hearth's event like its owner; the agent token cannot", async () => {
  const admin = { cookie: mintSession(19640) };
  const made = await create(eventBody(), admin);
  assert.equal(made.status, 201);
  const id = (await made.json()).data.event_id as string;
  const ticket = await makeTicket(id);
  process.env.SPARKZ_AGENT_TOKEN = "throwaway-agent-token";
  try {
    const agent = { headers: { "x-sparkz-admin-token": "throwaway-agent-token" } };
    assert.equal((await create(eventBody(), agent)).status, 401);
    assert.equal((await checkIn({ event_id: id, ticket_id: ticket }, agent)).status, 401);
    assert.equal((await cancel({ event_id: id }, agent)).status, 401);
    const door = req(`/api/event-tickets/list?event_id=${id}`, agent);
    assert.equal((await (await import("./list/route")).GET(door)).status, 401);
  } finally {
    delete process.env.SPARKZ_AGENT_TOKEN;
  }
  assert.equal((await checkIn({ event_id: id, ticket_id: ticket }, admin)).status, 200);
  assert.ok((await (await list(id, admin.cookie)).text()).includes("Ada"));
  assert.equal((await cancel({ event_id: id }, admin)).status, 200);
});

test("a name that looks like a spreadsheet formula is made plain text", () => {
  const csv = doorListCsv([{ id: "t", event_id: "e", holder_id: "h", door_name: '=HYPERLINK("x")', claimed_at: "2026-12-23", checked_in_at: null }]);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
});

test("a linked sign-in finds the same ticket and never takes a second seat", async () => {
  const id = await makeEvent();
  const ACCT = "33333333-3333-4333-8333-333333333333";
  const wallet = "0x" + "ab".repeat(20);
  const first = await claim({ event_id: id, door_name: "Ada" }, { cookie: mintAccountSession({ accountId: ACCT, fid: null, address: null }) });
  const ticket = (await first.json()).data.ticket_id;
  tables.accounts = [{ id: ACCT }];
  tables.account_identities = [
    { account_id: ACCT, provider: "farcaster", subject: "10" },
    { account_id: ACCT, provider: "wallet", subject: wallet },
  ];
  for (const cookie of [mintSession(10), mintAddressSession(wallet), mintAccountSession({ accountId: ACCT, fid: 10, address: wallet })]) {
    const again = await claim({ event_id: id, door_name: "Ada" }, { cookie });
    assert.equal(again.status, 200);
    assert.deepEqual((await again.json()).data, { ticket_id: ticket, already: true });
  }
  assert.equal(tables.event_tickets.length, 1);
  // A new ticket is saved under the sign-in in use, not under another of theirs.
  const other = await makeEvent();
  assert.equal((await claim({ event_id: other, door_name: "Ada" }, { cookie: mintAddressSession(wallet) })).status, 201);
  assert.equal(tables.event_tickets[1].holder_id, wallet);
});

test("a ticket for another event of the same Hearth is refused at the door", async () => {
  const tonight = await makeEvent();
  const ticket = await makeTicket(tonight);
  const tomorrow = await makeEvent();
  assert.equal((await checkIn({ ticket_id: ticket }, { cookie: owner() })).status, 400);
  assert.equal((await checkIn({ event_id: tomorrow, ticket_id: ticket }, { cookie: owner() })).status, 400);
  assert.equal(tables.event_tickets[0].checked_in_at, null);
  assert.equal((await (await checkIn({ event_id: tonight, ticket_id: ticket }, { cookie: owner() })).json()).data.checked_in, true);
});

test("events of a Hearth in review: only its owner sees them or claims", async () => {
  const id = await makeEvent();
  for (const review of ["pending", "rejected"]) {
    tables.hearths[0].metadata = { review };
    for (const cookie of [null, mintSession(10), mintSession(777)]) assert.equal((await events(cookie)).status, 400);
    assert.equal((await claim({ event_id: id, door_name: "Ada" }, { cookie: mintSession(10) })).status, 400);
    assert.equal((await events(owner())).status, 200);
  }
  assert.equal(tables.event_tickets.length, 0);
  assert.equal((await claim({ event_id: id, door_name: "Zed" }, { cookie: owner() })).status, 201);
});

test("someone the owner blocked does not see the events and cannot claim", async () => {
  const id = await makeEvent();
  tables.user_blocks = [{ id: "b", blocker_id: `fid:${OWNER}`, blocked_id: "fid:10" }];
  assert.equal((await events(mintSession(10))).status, 400);
  assert.equal((await claim({ event_id: id, door_name: "Ada" }, { cookie: mintSession(10) })).status, 400);
  assert.equal(tables.event_tickets.length, 0);
  assert.equal((await events(mintSession(11))).status, 200);
  await makeTicket(id, 11);
});

test("claiming is limited per person and per network", async () => {
  const id = await makeEvent({ capacity: 500 });
  const go = async (fid: number, ip: string) => (await claim({ event_id: id, door_name: "Ada" }, { cookie: mintSession(fid), headers: { "x-real-ip": ip } })).status;
  for (let i = 0; i < CLAIM_LIMIT; i++) assert.notEqual(await go(10, `1.1.1.${i}`), 429);
  assert.equal(await go(10, "1.1.2.1"), 429);
  assert.equal(await go(11, "1.1.2.1"), 201);
  for (let i = 0; i < CLAIM_NETWORK_LIMIT; i++) assert.equal(await go(1000 + i, "2.2.2.2"), 201);
  assert.equal(await go(5000, "2.2.2.2"), 429);
  assert.equal(await go(5000, "2.2.2.3"), 201);
});

test("cancel: owner only; then no list, no claims, nobody let in, and the door list stays", async () => {
  const id = await makeEvent();
  const ticket = await makeTicket(id);
  assert.equal((await cancel({ event_id: id })).status, 401);
  assert.equal((await cancel({ event_id: id }, { cookie: mintSession(777) })).status, 403);
  assert.equal((await cancel({ event_id: OTHER }, { cookie: owner() })).status, 400);
  assert.equal(tables.hearth_events[0].cancelled_at, null);
  assert.equal((await cancel({ event_id: id }, { cookie: owner() })).status, 200);
  const when = tables.hearth_events[0].cancelled_at;
  assert.ok(when);
  assert.equal((await cancel({ event_id: id }, { cookie: owner() })).status, 200);
  assert.equal(tables.hearth_events[0].cancelled_at, when);
  assert.equal((await (await events()).json()).data.events.length, 0);
  assert.equal((await claim({ event_id: id, door_name: "Ben" }, { cookie: mintSession(11) })).status, 409);
  assert.equal((await checkIn({ event_id: id, ticket_id: ticket }, { cookie: owner() })).status, 409);
  assert.ok((await (await list(id, owner())).text()).includes("Ada"));
});

test("the test database takes the same identity forms as migration 0036", async () => {
  const event = await makeEvent({ capacity: 50 });
  const db = fakeClientWithEventTickets(tables);
  const ask = (id: unknown) => db.rpc("claim_event_ticket", { p_event_id: event, p_holder_ids: [id], p_door_name: "Ada" });
  const good = ["fid:1", `fid:${"9".repeat(17)}`, "fid:12345678901234567890", `0x${"a".repeat(40)}`, "acct:11111111-1111-4111-8111-111111111111"];
  for (const id of good) {
    const { data, error } = await ask(id);
    assert.equal(error, null, id);
    assert.equal((data as { outcome: string }[])[0].outcome, "claimed", id);
  }
  const bad = ["fid:123456789012345678901", "fid:0", "fid:01", "fid:15 ", "bogus", "", `0x${"A".repeat(40)}`, "acct:abc", 15, null];
  for (const id of bad) assert.equal((await ask(id)).error?.code, "22023", String(id));
  assert.equal(tables.event_tickets.length, good.length);
});
