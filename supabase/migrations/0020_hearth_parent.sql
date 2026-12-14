-- 0020: a Hearth can sit under a parent Hearth (Zaal, 2 Dec 2026: "Making hearths also
-- available as sparkz is great", "Very modular").
--
-- First use: SONGCHAINN. Each artist on songchainn.xyz gets their own creator Hearth, and
-- that artist Hearth points at the songchainn Hearth as its parent, so the artist page can
-- show "part of SONGCHAINN" and the SONGCHAINN Hearth can list its artists. The artist
-- joining is also lit as a Spark on the parent; this column is the lasting link.
--
-- Additive and safe to re-run: one nullable column, one index. No existing row changes.
-- on delete set null: deleting a parent leaves its children standing, unparented.
-- One level is enough for now; the check only stops a Hearth naming itself.

alter table hearths
  add column if not exists parent_hearth_id uuid references hearths(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hearths_parent_not_self') then
    alter table hearths
      add constraint hearths_parent_not_self check (parent_hearth_id is null or parent_hearth_id <> id);
  end if;
end $$;

create index if not exists hearths_parent_idx on hearths(parent_hearth_id) where parent_hearth_id is not null;
