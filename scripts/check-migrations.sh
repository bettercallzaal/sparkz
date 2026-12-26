#!/usr/bin/env bash
# Checks supabase/migrations/ against a THROWAWAY Postgres. Runs in CI
# (.github/workflows/migrations-check.yml) on a service container, and locally against
# any empty database:
#
#   bash scripts/check-migrations.sh postgres://user:pass@localhost:5432/scratch
#
# What it checks, in order:
#   1. The real runner (scripts/db-migrate.sh, Neon mode, baseline 0000) applies every
#      migration in file-name order on an empty database, stopping on the first error.
#   2. A second run of the runner applies nothing (every file is recorded as applied).
#   3. Every migration from RERUN_FROM on is applied again by hand and must not error,
#      so a migration that is not idempotent fails here, not on Production.
#      0001 to 0005 are run-once by design (they predate the runner; 0005 is a rename and
#      says "run it ONCE"), so they are listed as skipped, not re-run.
#   4. Every table in the public schema has row-level security enabled. Any table without
#      it is listed and the check fails.
#   5. Every file in supabase/tests/ passes: each .sql in a transaction that is rolled
#      back, each .sh with the database URL as its argument.
#
# Fails closed: no psql, no URL, an unreachable database, a non-empty database, or zero
# tables after the run are all failures, never a pass.
#
# This does NOT replace the scratch Neon branch run that a migration PR cites before it
# merges (see CLAUDE.md): a plain Postgres is not Neon, and this run has no real data.
set -euo pipefail

RERUN_FROM="${RERUN_FROM:-0006}"
URL="${1:-${CHECK_DATABASE_URL:-}}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/supabase/migrations"

fail() { echo "FAIL: $*" >&2; exit 1; }

command -v psql >/dev/null 2>&1 || fail "psql is not installed"
[[ -n "$URL" ]] || fail "no database URL (pass it as the first argument or set CHECK_DATABASE_URL)"
psql "$URL" -v ON_ERROR_STOP=1 -At -c "select 1" >/dev/null || fail "cannot connect to the database"

# Refuse anything but an empty database, so this can never run against a real one.
existing="$(psql "$URL" -v ON_ERROR_STOP=1 -At -c \
  "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p','v','m')")"
[[ "$existing" == "0" ]] || fail "the public schema already has $existing relations; point this at an empty, throwaway database"

shopt -s nullglob
files=("$DIR"/*.sql)
(( ${#files[@]} > 0 )) || fail "no migrations found in $DIR"
echo "migrations: ${#files[@]} files in $DIR"

# 1 and 2: the real runner, twice. Neon mode with baseline 0000 applies every file.
run_runner() {
  env -u SUPABASE_DB_URL SPARKZ_DATABASE_URL="$URL" SPARKZ_DB_BASELINE=0000 \
    bash "$ROOT/scripts/db-migrate.sh"
}
echo "== pass 1: scripts/db-migrate.sh on an empty database"
run_runner
echo "== pass 2: scripts/db-migrate.sh again (must apply nothing)"
second="$(run_runner)"
echo "$second"
if grep -q '^apply ' <<<"$second"; then fail "the second runner pass applied migrations again"; fi
recorded="$(psql "$URL" -v ON_ERROR_STOP=1 -At -c "select count(*) from public._sparkz_migrations")"
[[ "$recorded" == "${#files[@]}" ]] || fail "runner recorded $recorded migrations, expected ${#files[@]}"

# 3: re-apply by hand everything from RERUN_FROM on.
echo "== pass 3: re-apply each migration from $RERUN_FROM on (must not error)"
for file in "${files[@]}"; do
  name="$(basename "$file" .sql)"
  if [[ "${name%%_*}" < "$RERUN_FROM" ]]; then
    echo "skip    $name (run-once, before $RERUN_FROM)"
    continue
  fi
  echo "reapply $name"
  psql "$URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$file" \
    || fail "$name errored on a second apply: it is not idempotent"
done

# 4: row-level security on every public table.
echo "== pass 4: row-level security on every table in public"
tables="$(psql "$URL" -v ON_ERROR_STOP=1 -At -c \
  "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p')")"
(( tables > 0 )) || fail "no tables in public after the migrations ran"
no_rls="$(psql "$URL" -v ON_ERROR_STOP=1 -At -c \
  "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity
   order by 1")"
if [[ -n "$no_rls" ]]; then
  echo "tables without row-level security:" >&2
  echo "$no_rls" | sed 's/^/  /' >&2
  fail "row-level security is off on the tables above"
fi
echo "rls: on for all $tables tables in public"

# 5: behaviour tests for database functions, each rolled back.
echo "== pass 5: supabase/tests"
for file in "$ROOT"/supabase/tests/*.sql; do
  echo "test    $(basename "$file")"
  { echo "begin;"; cat "$file"; echo "rollback;"; } | psql "$URL" -v ON_ERROR_STOP=1 -q \
    || fail "$(basename "$file") failed"
done
# Tests that need more than one session at once, or their own roles. Each cleans up after itself.
for file in "$ROOT"/supabase/tests/*.sh; do
  echo "test    $(basename "$file")"
  bash "$file" "$URL" || fail "$(basename "$file") failed"
done
echo "check-migrations: PASS"
