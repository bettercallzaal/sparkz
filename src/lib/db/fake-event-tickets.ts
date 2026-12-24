import { fakeClient, type FakeTables } from "./fake-client";

// The in-memory client plus claim_event_ticket (migration 0036), with the same rules and
// order. The function's own test is supabase/tests/0036_event_tickets.sql.
export function fakeClientWithEventTickets(tables: FakeTables) {
  const base = fakeClient(tables);
  return {
    ...base,
    async rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: null | { message: string; code?: string } }> {
      if (name !== "claim_event_ticket") return base.rpc(name, args);
      const answer = (outcome: string, ticket_id: unknown = null) => ({ data: [{ outcome, ticket_id }], error: null });
      const ev = (tables.hearth_events ??= []).find((e) => e.id === args.p_event_id);
      if (!ev) return answer("missing");
      const tickets = (tables.event_tickets ??= []);
      const ids = args.p_holder_ids;
      const known = /^(fid:[1-9][0-9]{0,19}|0x[0-9a-f]{40}|acct:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
      if (!Array.isArray(ids) || ids.length === 0 || !ids.every((i) => typeof i === "string" && known.test(i))) {
        return { data: null, error: { code: "22023", message: "p_holder_ids must hold at least one identity, each a known form" } };
      }
      const mine = tickets.find((t) => t.event_id === ev.id && ids.includes(t.holder_id));
      if (mine) return answer("already", mine.id);
      if (ev.cancelled_at || Date.parse(String(ev.ends_at)) <= Date.now()) return answer("closed");
      if (tickets.filter((t) => t.event_id === ev.id).length >= Number(ev.capacity)) return answer("full");
      const id = crypto.randomUUID();
      tickets.push({ id, event_id: ev.id, holder_id: ids[0], door_name: String(args.p_door_name).trim(), claimed_at: new Date().toISOString(), checked_in_at: null });
      return answer("claimed", id);
    },
  };
}
