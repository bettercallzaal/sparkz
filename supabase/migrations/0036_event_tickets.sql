-- Free event tickets on a Hearth, version 1 (iman-desk #288, Zaal's yes on 23 Dec 2026).
-- hearth_events: an event a Hearth owner sets up. event_tickets: one free ticket per
-- signed-in person per event. Written only by the verified-session API (service role);
-- RLS is on with no client policies, like hearth_votes. Additive and safe to run again.
create table if not exists hearth_events (
  id uuid primary key default gen_random_uuid(),
  hearth_id uuid not null references hearths(id) on delete cascade,
  created_by text not null check (char_length(created_by) between 5 and 80),
  name text not null check (char_length(name) between 2 and 120),
  place text not null check (char_length(place) between 2 and 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer not null check (capacity between 1 and 5000),
  -- Optional Hats Protocol hat for this event. The claimer mints it from their own wallet;
  -- Sparkz only stores which hat it is and never signs. A hat id is a uint256, so it is
  -- kept as decimal text, and it only means something together with its chain.
  hat_id text check (hat_id is null or hat_id ~ '^[1-9][0-9]{0,77}$'),
  hat_chain_id integer check (hat_chain_id is null or hat_chain_id > 0),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint hearth_events_ends_after_start check (ends_at > starts_at),
  constraint hearth_events_hat_needs_chain check ((hat_id is null) = (hat_chain_id is null))
);
create index if not exists hearth_events_hearth_idx on hearth_events(hearth_id, starts_at desc);

create table if not exists event_tickets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references hearth_events(id) on delete cascade,
  -- One ticket per signed-in person: "fid:<n>", a lowercased address, or "acct:<id>".
  holder_id text not null check (char_length(holder_id) between 5 and 80),
  -- The name the holder typed for the door list. The Hearth owner and Sparkz admins see it.
  door_name text not null check (char_length(door_name) between 1 and 60),
  claimed_at timestamptz not null default now(),
  checked_in_at timestamptz,
  unique (event_id, holder_id)
);
create index if not exists event_tickets_event_idx on event_tickets(event_id, claimed_at);
create index if not exists event_tickets_holder_idx on event_tickets(holder_id);

-- Claim one ticket. Locking the event row makes count-then-insert serial for that event, so
-- two people claiming the last ticket at the same moment cannot both get it. A second claim
-- by the same person returns their existing ticket and never uses another seat.
-- p_holder_ids is a JSON list of every identity the person signs in with, the current one
-- first: ["fid:10", "0xabc...", "acct:<id>"]. Linking a sign-in changes which identity is
-- current, so a ticket under any of them is theirs. New tickets are saved under the first.
-- Any other form is refused, an address with capitals too: it would count as a new person.
-- It is jsonb, not text[], because the Neon client sends a list argument as JSON text.
-- outcome: claimed, already, full, closed (cancelled or over), missing.
create or replace function claim_event_ticket(
  p_event_id uuid,
  p_holder_ids jsonb,
  p_door_name text
) returns table(outcome text, ticket_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ev hearth_events%rowtype;
  existing uuid;
  taken integer;
begin
  if p_holder_ids is null or jsonb_typeof(p_holder_ids) <> 'array' then
    raise exception 'p_holder_ids must be a JSON list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_holder_ids) = 0
     or exists (
       select 1 from jsonb_array_elements(p_holder_ids) e
       where jsonb_typeof(e) <> 'string'
          or e #>> '{}' !~ '^(fid:[1-9][0-9]{0,15}|0x[0-9a-f]{40}|acct:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$'
     ) then
    raise exception 'p_holder_ids must hold at least one identity, each a known form' using errcode = '22023';
  end if;

  select * into ev from hearth_events where id = p_event_id for update;
  if not found then
    return query select 'missing'::text, null::uuid;
    return;
  end if;

  select t.id into existing from event_tickets t
  where t.event_id = p_event_id and p_holder_ids ? t.holder_id
  order by t.claimed_at, t.id
  limit 1;
  if existing is not null then
    return query select 'already'::text, existing;
    return;
  end if;

  if ev.cancelled_at is not null or ev.ends_at <= now() then
    return query select 'closed'::text, null::uuid;
    return;
  end if;

  select count(*) into taken from event_tickets t where t.event_id = p_event_id;
  if taken >= ev.capacity then
    return query select 'full'::text, null::uuid;
    return;
  end if;

  insert into event_tickets (event_id, holder_id, door_name)
  values (p_event_id, p_holder_ids->>0, trim(p_door_name))
  returning id into existing;
  return query select 'claimed'::text, existing;
end;
$$;

revoke all on function claim_event_ticket(uuid, jsonb, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function claim_event_ticket(uuid, jsonb, text) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function claim_event_ticket(uuid, jsonb, text) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function claim_event_ticket(uuid, jsonb, text) to service_role';
  end if;
end;
$$;

alter table hearth_events enable row level security;
alter table event_tickets enable row level security;
notify pgrst, 'reload schema';
