// Free event tickets on a Hearth (migration 0036, iman-desk #288). Server-side use only.
// A ticket id is a random UUID, so it cannot be guessed. It is still not enough on its own:
// only the ticket's holder can see it, and only the event's Hearth owner can check it in.
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveIdentities } from "@/lib/accounts";
import { viewerIdentity } from "@/lib/moderation";
import type { SessionClaims } from "@/lib/session";

export const MAX_CAPACITY = 5000;

// Claims per 10 minutes, per person and per network. A venue shares one address, so the
// network limit is the wider one. Per server instance (lib/memory-limit.ts); the seats
// themselves are counted in the database.
export const CLAIM_LIMIT = 20;
export const CLAIM_NETWORK_LIMIT = 100;
export const CLAIM_WINDOW_MS = 10 * 60 * 1000;

export interface HearthEvent {
  id: string;
  hearth_id: string;
  created_by: string;
  name: string;
  place: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  hat_id: string | null;
  hat_chain_id: number | null;
  cancelled_at: string | null;
}

export interface EventTicket {
  id: string;
  event_id: string;
  holder_id: string;
  door_name: string;
  claimed_at: string;
  checked_in_at: string | null;
}

/** What anyone who can see the Hearth may read. No names and no holder ids, only a count. */
export interface PublicEvent {
  id: string;
  name: string;
  place: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  left: number;
  hat_id: string | null;
  hat_chain_id: number | null;
}

export const createEventBody = z
  .object({
    hearth_id: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    place: z.string().trim().min(2).max(200),
    starts_at: z.string().datetime({ offset: true }),
    ends_at: z.string().datetime({ offset: true }),
    capacity: z.number().int().min(1).max(MAX_CAPACITY),
    hat_id: z.string().regex(/^[1-9][0-9]{0,77}$/).optional(),
    hat_chain_id: z.number().int().positive().max(2147483647).optional(),
  })
  .strict()
  .refine((b) => Date.parse(b.ends_at) > Date.parse(b.starts_at), { path: ["ends_at"], message: "The end must be after the start" })
  .refine((b) => (b.hat_id === undefined) === (b.hat_chain_id === undefined), { path: ["hat_id"], message: "A hat needs its chain" });

export const claimBody = z.object({ event_id: z.string().uuid(), door_name: z.string().trim().min(1).max(60) }).strict();
export const checkInBody = z.object({ event_id: z.string().uuid(), ticket_id: z.string().uuid() }).strict();
export const cancelEventBody = z.object({ event_id: z.string().uuid() }).strict();

/**
 * Every identity this person signs in with, the current one first, in the form
 * claim_event_ticket takes. A ticket claimed under any of them is theirs.
 */
export async function holderIds(claims: SessionClaims): Promise<string[]> {
  const me = viewerIdentity(claims);
  const ids = await resolveIdentities(claims);
  const all = [...ids.fids.map((f) => `fid:${f}`), ...ids.addresses, ...ids.accountIds.map((a) => `acct:${a}`)];
  return me ? [...new Set([me, ...all])] : [];
}

export async function loadEvent(sb: SupabaseClient, id: string): Promise<HearthEvent | null> {
  const { data, error } = await sb.from("hearth_events").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as HearthEvent | null) ?? null;
}

async function ticketsTaken(sb: SupabaseClient, eventId: string): Promise<number> {
  const { count, error } = await sb.from("event_tickets").select("id", { count: "exact", head: true }).eq("event_id", eventId);
  if (error) throw error;
  // A count that did not come back is a failed read, never "every seat is free".
  if (typeof count !== "number") throw new Error("event_tickets count missing");
  return count;
}

/** Events on a Hearth that are not cancelled and not over, soonest first. */
export async function openEvents(sb: SupabaseClient, hearthId: string, now: Date): Promise<PublicEvent[]> {
  const { data, error } = await sb
    .from("hearth_events")
    .select("*")
    .eq("hearth_id", hearthId)
    .is("cancelled_at", null)
    .gt("ends_at", now.toISOString())
    .order("starts_at", { ascending: true })
    .limit(20);
  if (error) throw error;
  const out: PublicEvent[] = [];
  for (const e of (data ?? []) as HearthEvent[]) {
    out.push({
      id: e.id,
      name: e.name,
      place: e.place,
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      capacity: e.capacity,
      left: Math.max(0, e.capacity - (await ticketsTaken(sb, e.id))),
      hat_id: e.hat_id,
      hat_chain_id: e.hat_chain_id,
    });
  }
  return out;
}

/** Every ticket for an event, in pages, so the database row cap cannot cut the door list short. */
export async function allTickets(sb: SupabaseClient, eventId: string): Promise<EventTicket[]> {
  const rows: EventTicket[] = [];
  for (let after: string | null = null; ; ) {
    let q = sb.from("event_tickets").select("*").eq("event_id", eventId);
    if (after !== null) q = q.gt("id", after);
    const { data, error } = await q.order("id", { ascending: true }).limit(500);
    if (error) throw error;
    const page = (data ?? []) as EventTicket[];
    if (page.length === 0) break;
    rows.push(...page);
    after = page[page.length - 1].id;
  }
  return rows.sort((a, b) => Date.parse(a.claimed_at) - Date.parse(b.claimed_at));
}

// Door names are typed by strangers and the list is opened in a spreadsheet, so a cell that
// starts like a formula gets a leading apostrophe, and every cell is quoted.
function csvCell(value: string): string {
  const safe = /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The door list to download before the doors open. */
export function doorListCsv(tickets: readonly EventTicket[]): string {
  const lines = tickets.map((t) => [t.door_name, t.id, t.claimed_at, t.checked_in_at ?? ""].map((v) => csvCell(String(v))).join(","));
  return ["Name,Ticket,Claimed,Checked in", ...lines].join("\r\n") + "\r\n";
}
