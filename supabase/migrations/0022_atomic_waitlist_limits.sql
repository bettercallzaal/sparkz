-- The public waitlist quotas must be shared across serverless instances. Serialize joins
-- with a transaction-scoped advisory lock, then check both windows and insert in one call.
alter table waitlist add column if not exists ip_hash text;
create index if not exists waitlist_ip_created_idx on waitlist(ip_hash, created_at);

create or replace function join_waitlist_with_limits(
  p_email text,
  p_ref text,
  p_interest text,
  p_ip_hash text,
  p_site_limit integer,
  p_site_window_seconds integer,
  p_ip_limit integer,
  p_ip_window_seconds integer
) returns table(accepted boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  site_count integer;
  ip_count integer;
begin
  -- The same lock makes the count-and-insert critical section serial across transactions.
  perform pg_advisory_xact_lock(538, 1);

  select count(*) into site_count
  from waitlist
  where created_at >= now() - make_interval(secs => p_site_window_seconds);

  if site_count >= p_site_limit then
    return query select false;
    return;
  end if;

  select count(*) into ip_count
  from waitlist
  where ip_hash = p_ip_hash
    and created_at >= now() - make_interval(secs => p_ip_window_seconds);

  if ip_count >= p_ip_limit then
    return query select false;
    return;
  end if;

  insert into waitlist (email, ref, interest, ip_hash)
  values (lower(trim(p_email)), p_ref, p_interest, p_ip_hash)
  on conflict (email) do nothing;

  -- Duplicate emails retain the route's existing non-enumerating success behavior.
  return query select true;
end;
$$;

revoke all on function join_waitlist_with_limits(text, text, text, text, integer, integer, integer, integer)
  from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function join_waitlist_with_limits(text, text, text, text, integer, integer, integer, integer) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function join_waitlist_with_limits(text, text, text, text, integer, integer, integer, integer) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function join_waitlist_with_limits(text, text, text, text, integer, integer, integer, integer) to service_role';
  end if;
end;
$$;

notify pgrst, 'reload schema';
