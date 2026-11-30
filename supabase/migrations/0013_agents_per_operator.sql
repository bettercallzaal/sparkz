-- Replace the name-only uniqueness rule with an operator/name key. This separates rows
-- by the operator string supplied in the PR body (or GitHub-author fallback); it does not
-- verify operator identity. The route's current agent upsert is at route.ts:122.
-- 0012 made agents.name unique on its own; it is already applied in Production, so this is
-- a new migration, not an edit of 0012. Additive and safe to re-run.

alter table agents drop constraint if exists agents_name_key;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'agents_operator_name_unique'
  ) then
    alter table agents add constraint agents_operator_name_unique unique (operator, name);
  end if;
end $$;

notify pgrst, 'reload schema';
