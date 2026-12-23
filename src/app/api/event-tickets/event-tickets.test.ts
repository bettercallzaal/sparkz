import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintAddressSession, mintAccountSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, setFakeMaxRows, type FakeTables } from "@/lib/db/fake-client";
import { doorListCsv } from "@/lib/event-tickets";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OWNER = 4242;
const day = 24 * 3600 * 1000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  setFakeMaxRows(null);
  tables = {
    hearths: [
      { id: HEARTH, slug: "h", name: "H", metadata: null, owner_fid: OWNER, owner_wallet: null },
      { id: OTHER, slug: "o", name: "O", metadata: null, owner_fid: 777, owner_wallet: null },
    ],
    hearth_events: [],
    event_tickets: [],
  };
  setServiceClientForTests(fakeClient(tables));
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
  const bad = [{ ends_at: at(day / 2) }, { starts_at: at(-2 * day), ends_at: at(-day) }, { capacity: 0 }, { capacity: 5001 }, { hat_id: "12" }, { hat_chain_id: 10 }, { created_by: "fid:1" }];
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
  assert.equal((await checkIn({ ticket_id: ticket }, evil)).status, 403);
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
  assert.equal((await checkIn({ ticket_id: ticket })).status, 401);
  assert.equal((await checkIn({ ticket_id: ticket }, { cookie: mintSession(10) })).status, 403); // the holder cannot let themselves in
  assert.equal((await checkIn({ ticket_id: ticket }, { cookie: mintSession(777) })).status, 403); // another Hearth's owner
  assert.equal(tables.event_tickets[0].checked_in_at, null);
  const one = (await (await checkIn({ ticket_id: ticket }, { cookie: owner() })).json()).data;
  assert.equal(one.checked_in, true);
  assert.equal(one.door_name, "Ada");
  const two = (await (await checkIn({ ticket_id: ticket }, { cookie: owner() })).json()).data;
  assert.equal(two.checked_in, false);
  assert.equal(two.checked_in_at, one.checked_in_at);
  assert.equal((await checkIn({ ticket_id: OTHER }, { cookie: owner() })).status, 400);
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

test("a name that looks like a spreadsheet formula is made plain text", () => {
  const csv = doorListCsv([{ id: "t", event_id: "e", holder_id: "h", door_name: '=HYPERLINK("x")', claimed_at: "2026-12-23", checked_in_at: null }]);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
});
