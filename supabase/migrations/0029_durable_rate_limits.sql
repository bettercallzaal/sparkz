-- A shared, durable sliding-window limiter for public routes whose throttle used to live in
-- one server instance's memory (email sign-in start, Hypersnap submit). Additive and safe
-- to re-run: one new table and one new function, no existing table or row changes.
--
-- rate_limit_hit(key, limit, window) serializes callers per key with a transaction-scoped
-- advisory lock, counts the hits inside the window, and records a hit only when the call is
-- allowed (a refused call is not counted, same as lib/memory-limit.ts). It returns
-- limited = true when the caller is over the limit. Expired rows for the key are pruned on
-- each call. A key that hits once and never returns would otherwise keep its row forever, so
-- each call also sweeps at most 100 rows of ANY key older than one day (longer than any
-- window a caller uses), so the table stays small without a cron job. A row exactly at the
-- window cutoff still counts (hit_at >= now - window); only strictly older rows expire.
--
-- RLS on, no anon policies, execute granted to service_role only: the server is the one door.

create table if not exists rate_limit_hits (
  id          bigserial primary key,
  key         text not null check (char_length(key) between 1 and 200),
  hit_at      timestamptz not null default now()
);
create index if not exists rate_limit_hits_key_hit_idx on rate_limit_hits(key, hit_at);
-- For the clean-up sweep below, which looks for old rows of any key on every call.
create index if not exists rate_limit_hits_hit_at_idx on rate_limit_hits(hit_at);

alter table rate_limit_hits enable row level security;

create or replace function rate_limit_hit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
) returns table(limited boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hit_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('rate_limit_hit:' || p_key, 0));

  delete from rate_limit_hits
  where key = p_key
    and hit_at < now() - make_interval(secs => p_window_seconds);

  delete from rate_limit_hits
  where id in (
    select id from rate_limit_hits
    where hit_at < now() - interval '1 day'
    limit 100 for update skip locked
  );

  select count(*) into hit_count
  from rate_limit_hits
  where key = p_key;

  if hit_count >= p_limit then
    return query select true;
    return;
  end if;

  insert into rate_limit_hits (key) values (p_key);
  return query select false;
end;
$$;

revoke all on function rate_limit_hit(text, integer, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function rate_limit_hit(text, integer, integer) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function rate_limit_hit(text, integer, integer) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function rate_limit_hit(text, integer, integer) to service_role';
  end if;
end;
$$;

notify pgrst, 'reload schema';
