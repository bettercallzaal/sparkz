-- 0021: the lifecycle of a Hearth: draft, proposed, approved, not_passed, withdrawn.
--
-- One column says what a Hearth may show. src/lib/hearth-lifecycle.ts reads it for every
-- public read. Until now the only state was metadata.review (null or approved = public).
--
-- Backfill: no review flag or approved -> approved (existing Hearths stay as they are);
-- pending, rejected or any other value -> draft (private, nothing newly shown).
--
-- metadata.review stays in step for one release: a trigger sets lifecycle whenever a row is
-- inserted or its review flag changes without lifecycle changing, so the routes that still
-- write the flag keep working. The default is approved, so a row inserted by a path that
-- sets no review flag (operator-made, partner-made) is public exactly as before.
--
-- Additive and safe to re-run. The reverse statements are in the comment at the end.

alter table hearths add column if not exists lifecycle text not null default 'approved';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hearths_lifecycle_values') then
    alter table hearths
      add constraint hearths_lifecycle_values
      check (lifecycle in ('draft', 'proposed', 'approved', 'not_passed', 'withdrawn'));
  end if;
end $$;

-- Backfill only rows still on the default whose review flag says they are not public.
-- A row already moved to another state is left alone, so a re-run changes nothing.
update hearths
   set lifecycle = 'draft'
 where lifecycle = 'approved'
   and metadata ->> 'review' is not null
   and metadata ->> 'review' <> 'approved';

create or replace function hearths_sync_lifecycle() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.metadata ->> 'review' is not null and new.metadata ->> 'review' <> 'approved'
       and new.lifecycle = 'approved' then
      new.lifecycle := 'draft';
    end if;
  elsif (new.metadata ->> 'review') is distinct from (old.metadata ->> 'review')
        and new.lifecycle is not distinct from old.lifecycle then
    new.lifecycle := case
      when new.metadata ->> 'review' is null or new.metadata ->> 'review' = 'approved' then 'approved'
      else 'draft'
    end;
  end if;
  return new;
end $$;

drop trigger if exists hearths_sync_lifecycle on hearths;
create trigger hearths_sync_lifecycle
  before insert or update on hearths
  for each row execute function hearths_sync_lifecycle();

create index if not exists hearths_lifecycle_idx on hearths(lifecycle);

-- Reverse (run by hand if needed):
--   drop trigger if exists hearths_sync_lifecycle on hearths;
--   drop function if exists hearths_sync_lifecycle();
--   drop index if exists hearths_lifecycle_idx;
--   alter table hearths drop constraint if exists hearths_lifecycle_values;
--   alter table hearths drop column if exists lifecycle;
