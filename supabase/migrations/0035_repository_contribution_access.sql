-- Bind contribution history and revocation state to GitHub's immutable repository ID.
alter table contribution_records
  add column if not exists repo_id bigint;

create index if not exists contribution_records_repo_id_idx
  on contribution_records(repo_id);

create table if not exists repository_contribution_access (
  repo_id bigint primary key,
  repo text not null,
  revoked boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table repository_contribution_access enable row level security;
