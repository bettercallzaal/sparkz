-- One row per picture uploaded for a Hearth, so /api/upload can cap uploads per Hearth per
-- day (ORD-1374, Jose's review 3 Dec 2026; shipped under ORD-2250). Counted in Postgres, not
-- in server memory, so the cap holds across serverless instances.
-- Additive and safe to re-run: one new table, one index and one function; no existing table
-- or row changes. Deleting a Hearth deletes its rows.
--
-- reserve_hearth_upload does the count and the insert in one call, the way
-- join_waitlist_with_limits (0022) does for the waitlist:
-- - a transaction-scoped advisory lock per Hearth makes count-then-insert serial, so two
--   uploads racing for the last slot cannot both pass, and cannot both be refused;
-- - the window is measured with the database clock (now()), not each server's clock.
-- Under the cap it inserts a row and returns its id. At the cap it inserts nothing and
-- returns retry_after_seconds: when the oldest counted upload leaves the window.
--
-- RLS on, no anon policies: only the server upload route reads or writes the table, and only
-- the service role may call the function.

create table if not exists hearth_uploads (
  id          uuid primary key default gen_random_uuid(),
  hearth_id   uuid not null references hearths(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index if not exists hearth_uploads_hearth_created_idx
  on hearth_uploads (hearth_id, created_at);

alter table hearth_uploads enable row level security;

create or replace function reserve_hearth_upload(
  p_hearth_id uuid,
  p_limit integer,
  p_window_seconds integer
) returns table(id uuid, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  window_start timestamptz := now() - make_interval(secs => p_window_seconds);
  used integer;
  oldest timestamptz;
  new_id uuid;
begin
  -- One lock per Hearth (the first key is this feature's own number, 2250).
  perform pg_advisory_xact_lock(2250, hashtext(p_hearth_id::text));

  select count(*), min(u.created_at) into used, oldest
  from hearth_uploads u
  where u.hearth_id = p_hearth_id
    and u.created_at > window_start;

  if used >= p_limit then
    return query select null::uuid,
      greatest(1, ceil(extract(epoch from (oldest + make_interval(secs => p_window_seconds) - now()))))::integer;
    return;
  end if;

  insert into hearth_uploads (hearth_id) values (p_hearth_id) returning hearth_uploads.id into new_id;
  return query select new_id, null::integer;
end;
$$;

revoke all on function reserve_hearth_upload(uuid, integer, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function reserve_hearth_upload(uuid, integer, integer) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function reserve_hearth_upload(uuid, integer, integer) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function reserve_hearth_upload(uuid, integer, integer) to service_role';
  end if;
end;
$$;

notify pgrst, 'reload schema';
