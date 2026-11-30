-- Merged pull request provenance for open-source Hearths. Additive and safe to re-run.
-- Records are written by the GitHub webhook through the server-only service client. RLS
-- stays enabled without anon policies; public Hearth reads use trusted server routes.

create table if not exists contribution_records (
  id                  uuid primary key default gen_random_uuid(),
  repo                text not null,
  pr_number           integer not null check (pr_number > 0),
  title               text not null,
  url                 text not null,
  merged_at           timestamptz not null,
  operator            text not null,
  author              text not null,
  contribution_type   text check (contribution_type in ('human', 'ai', 'mixed')),
  agent               text,
  hearth_id           uuid references hearths(id) on delete set null,
  closed_issue_numbers integer[] not null default '{}',
  bounty_url          text,
  bounty_status       text check (bounty_status in ('paid', 'unfunded')),
  models              text,
  process_and_skills  text,
  shareable_outputs   text,
  provenance_missing  boolean not null default false,
  delivery_id         text,
  created_at          timestamptz not null default now(),
  constraint contribution_records_repo_pr_unique unique (repo, pr_number)
);

create index if not exists contribution_records_hearth_merged_idx
  on contribution_records(hearth_id, merged_at desc);

create table if not exists agents (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  operator       text not null,
  payout_wallet  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table contribution_records enable row level security;
alter table agents enable row level security;

notify pgrst, 'reload schema';
