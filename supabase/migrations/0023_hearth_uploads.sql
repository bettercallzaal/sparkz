-- One row per picture uploaded for a Hearth, so /api/upload can cap uploads per Hearth per
-- day (ORD-1374, Jose's review 3 Dec 2026). Counted in Postgres the way boosts are
-- (src/lib/rate-limit.ts), not in server memory, so the cap holds across instances.
-- Additive and safe to re-run: one new table and one index, no existing table or row
-- changes.
--
-- The route writes the row before it stores the file and counts the rows for the Hearth
-- in the last 24 hours, its own included; over the cap, it deletes its row and refuses.
-- Deleting a Hearth deletes its rows.
--
-- RLS on, no anon policies: only the server upload route reads or writes it.

create table if not exists hearth_uploads (
  id          uuid primary key default gen_random_uuid(),
  hearth_id   uuid not null references hearths(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index if not exists hearth_uploads_hearth_created_idx
  on hearth_uploads (hearth_id, created_at);

alter table hearth_uploads enable row level security;

notify pgrst, 'reload schema';
