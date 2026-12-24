-- The stored operator on a contribution record is declared in the pull request body.
-- Record whether that declaration names the GitHub account that opened the pull
-- request, so a reader can tell a confirmed operator from a declared one. Additive
-- and safe to re-run: one nullable column, backfilled from the stored operator and
-- author. Null means the row predates the flag and was not backfilled.
--
-- RLS is already enabled on contribution_records (migration 0012) with no anon
-- policies; this migration adds no table and no policy.

alter table contribution_records
  add column if not exists operator_is_author boolean;

update contribution_records
set operator_is_author = lower(operator) = lower(author)
where operator_is_author is null;

notify pgrst, 'reload schema';
