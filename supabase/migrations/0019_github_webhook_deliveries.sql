-- GitHub webhook deliveries the merged-PR webhook has handled. Additive and safe to re-run:
-- one new table, no existing table or row changes.
--
-- delivery_id is GitHub's X-GitHub-Delivery value. It is the primary key, so a redelivery
-- of the same event is recognized and does nothing. A row is written only after the
-- contribution record and agent writes succeed, so a delivery that failed part way is
-- retried in full by GitHub.
--
-- RLS on, no anon policies: only the server webhook route reads or writes it.

create table if not exists github_webhook_deliveries (
  delivery_id  text primary key check (char_length(delivery_id) between 1 and 200),
  repo         text not null,
  pr_number    integer not null check (pr_number > 0),
  received_at  timestamptz not null default now()
);

alter table github_webhook_deliveries enable row level security;

notify pgrst, 'reload schema';
