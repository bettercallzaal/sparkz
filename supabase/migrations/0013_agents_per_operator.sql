-- Agents are keyed per operator, so one operator's PR cannot overwrite another
-- operator's agent row or payout link. Migration 0012 made agents.name unique.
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
