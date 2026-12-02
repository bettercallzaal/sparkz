-- Depends only on 0012_contribution_records.sql; safe whether or not 0013 is applied.
-- Optional operator-reported work and webhook-verified repository visibility.
alter table contribution_records
  add column if not exists non_code_work text,
  add column if not exists repo_visibility text;
