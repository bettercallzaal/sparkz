-- Replace the name-only uniqueness rule with an operator/name key. This separates rows
-- by the operator string supplied in the PR body (or GitHub-author fallback); it does not
-- verify operator identity. The webhook inserts agents and treats a duplicate (operator, name) as already present.
-- 0012 made agents.name unique on its own; it is already applied in Production, so this
-- migration replaces that uniqueness rule rather than editing 0012. It is safe to re-run.

alter table public.agents drop constraint if exists agents_name_key;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'agents_operator_name_unique'
      and conrelid = 'public.agents'::regclass
  ) then
    alter table public.agents add constraint agents_operator_name_unique unique (operator, name);
  end if;
end $$;

notify pgrst, 'reload schema';
