-- Agents are keyed per operator, so one operator's PR cannot overwrite another operator's
-- agent row or payout link (Desktop grade of #480, route.ts:106 and 0012 line 34).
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
