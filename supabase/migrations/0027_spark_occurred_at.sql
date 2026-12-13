-- ORD-1999: a Spark has a date it happened on, which may be in the past (a retroactive Spark).
-- Additive and idempotent. Existing rows take their created_at, so their order is unchanged.
alter table sparks add column if not exists occurred_at timestamptz;
update sparks set occurred_at = created_at where occurred_at is null;
alter table sparks alter column occurred_at set default now();
alter table sparks alter column occurred_at set not null;
create index if not exists sparks_hearth_occurred_idx on sparks(hearth_id, occurred_at desc);
notify pgrst, 'reload schema';
