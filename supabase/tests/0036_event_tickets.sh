#!/usr/bin/env bash
# Two things the single-session test for migration 0036 cannot see, run by
# scripts/check-migrations.sh on a throwaway database:
#   1. Claims for one event wait for each other (the row lock in claim_event_ticket).
#   2. Only service_role may run claim_event_ticket.
set -euo pipefail
URL="${1:?database URL}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
run() { psql "$URL" -v ON_ERROR_STOP=1 -qAt "$@"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

tmp="$(mktemp -d)"
first_pid=""
cleanup() {
  if [[ -n "$first_pid" ]]; then kill "$first_pid" 2>/dev/null || true; fi
  run -c "delete from hearths where slug = 'ticket-race'" || true
  rm -f "$tmp/first" "$tmp/second"; rmdir "$tmp" || true
}
trap cleanup EXIT

hearth="$(run -c "insert into hearths (slug, type, name) values ('ticket-race', 'culture', 'Ticket race') returning id")"

# The first session claims and keeps its transaction open until it SEES the second one
# waiting on a lock. With no lock the second never waits, and the first raises.
race() { # what, seats, first identities, second identities, outcome the second must get
  local what="$1" seats="$2" ids_a="$3" ids_b="$4" want="$5" ev got n
  ev="$(run -c "insert into hearth_events (hearth_id, created_by, name, place, starts_at, ends_at, capacity)
    values ('$hearth', 'fid:1', 'Race night', 'Lusaka', now() + interval '1 day', now() + interval '2 days', $seats) returning id")"
  PGAPPNAME=ticket_first run > "$tmp/first" 2>&1 <<SQL &
begin;
select outcome from claim_event_ticket('$ev', '$ids_a', 'First');
do \$\$
begin
  for i in 1..200 loop
    perform pg_stat_clear_snapshot();
    if exists (select 1 from pg_stat_activity where datname = current_database()
               and application_name = 'ticket_second' and wait_event_type = 'Lock') then return; end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'the second claim never waited for the first';
end;
\$\$;
commit;
SQL
  first_pid=$!
  # Start the second only once the first holds its claim.
  for _ in $(seq 1 200); do
    if grep -q . "$tmp/first"; then break; fi
    sleep 0.05
  done
  [[ "$(head -1 "$tmp/first")" == "claimed" ]] || fail "$what: the first claim gave: $(cat "$tmp/first")"
  PGAPPNAME=ticket_second run -c "select outcome from claim_event_ticket('$ev', '$ids_b', 'Second')" > "$tmp/second" 2>&1 \
    || fail "$what: the second claim failed: $(cat "$tmp/second")"
  wait "$first_pid" || { first_pid=""; fail "$what: $(cat "$tmp/first")"; }
  first_pid=""
  got="$(cat "$tmp/second")"
  n="$(run -c "select count(*) from event_tickets where event_id = '$ev'")"
  [[ "$got" == "$want" && "$n" == "1" ]] || fail "$what: the second claim gave '$got' (want '$want') and there are $n tickets (want 1)"
  echo "ok      $what"
}
race "two people, one seat" 1 '["fid:20"]' '["fid:21"]' full
race "one person, two sign-ins at once" 5 '["fid:22", "acct:00000000-0000-4000-8000-000000000004"]' '["acct:00000000-0000-4000-8000-000000000004", "fid:22"]' already

# Who may run it. The roles are made here because a plain Postgres has none; the grants
# stand for what Supabase gives new functions by default. All of it is rolled back.
{
  cat <<'SQL'
begin;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if;
  end loop;
end;
$$;
drop function claim_event_ticket(uuid, jsonb, text);
alter default privileges in schema public grant execute on functions to anon, authenticated;
SQL
  cat "$ROOT/supabase/migrations/0036_event_tickets.sql"
  cat <<'SQL'
do $$
declare f regprocedure := 'claim_event_ticket(uuid, jsonb, text)'::regprocedure;
begin
  assert not exists (
    select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = f and a.grantee = 0), 'everyone may run claim_event_ticket';
  assert not has_function_privilege('anon', f, 'execute'), 'anon may run claim_event_ticket';
  assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated may run claim_event_ticket';
  assert has_function_privilege('service_role', f, 'execute'), 'service_role may not run claim_event_ticket';
end;
$$;
rollback;
SQL
} | run || fail "who may run claim_event_ticket"
echo "ok      only service_role may run claim_event_ticket"
