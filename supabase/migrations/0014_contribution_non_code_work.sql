-- Optional operator-reported work and webhook-verified repository visibility.
alter table contribution_records
  add column if not exists non_code_work text,
  add column if not exists repo_visibility text;
