-- Record one GitHub webhook delivery in a single transaction: the delivery log,
-- the contribution record, and the agent row are written together or not at all,
-- so a failure part way leaves none of the three behind and GitHub's redelivery retries the
-- whole delivery. Additive and safe to re-run: one function, no table changes.
--
-- Depends on migrations 0025 (operator_is_author), 0034 (non_code_work,
-- repo_visibility) and 0035 (repo_id).
--
-- p_repo is the record key (stable across renames). p_log_repo is the repository
-- name written to the delivery log.
--
-- Returns one row: status 'duplicate' when the delivery id was already handled
-- (nothing is written), otherwise 'recorded'. A later delivery for the same pull
-- request keeps the first record: the agent write follows the stored record, so it
-- cannot name a different agent or operator than the first delivery stored.

create or replace function record_github_delivery(
  p_delivery_id text,
  p_repo text,
  p_log_repo text,
  p_repo_id bigint,
  p_pr_number integer,
  p_title text,
  p_url text,
  p_merged_at timestamptz,
  p_operator text,
  p_operator_is_author boolean,
  p_author text,
  p_contribution_type text,
  p_agent text,
  p_hearth_id uuid,
  p_closed_issue_numbers jsonb,
  p_bounty_url text,
  p_bounty_status text,
  p_models text,
  p_process_and_skills text,
  p_shareable_outputs text,
  p_non_code_work text,
  p_provenance_missing boolean
) returns table(status text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  logged integer;
  stored_agent text;
  stored_operator text;
  stored_operator_is_author boolean;
begin
  -- The delivery id is the unique key. Logging it first, inside the transaction,
  -- makes a redelivery a no-op while a failed delivery still rolls back in full.
  insert into github_webhook_deliveries (delivery_id, repo, pr_number)
  values (p_delivery_id, p_log_repo, p_pr_number)
  on conflict (delivery_id) do nothing;
  get diagnostics logged = row_count;
  if logged = 0 then
    return query select 'duplicate'::text;
    return;
  end if;

  insert into contribution_records (
    repo, repo_id, repo_visibility, pr_number, title, url, merged_at, operator, operator_is_author, author,
    contribution_type, agent, hearth_id, closed_issue_numbers, bounty_url,
    bounty_status, models, process_and_skills, shareable_outputs,
    non_code_work, provenance_missing, delivery_id
  ) values (
    p_repo, p_repo_id, 'public', p_pr_number, p_title, p_url, p_merged_at, p_operator,
    p_operator_is_author, p_author, p_contribution_type, p_agent, p_hearth_id,
    coalesce(
      (select array_agg(value::integer) from jsonb_array_elements_text(p_closed_issue_numbers)),
      '{}'::integer[]
    ),
    p_bounty_url, p_bounty_status, p_models, p_process_and_skills,
    p_shareable_outputs, p_non_code_work, p_provenance_missing, p_delivery_id
  )
  on conflict (repo, pr_number) do nothing;

  -- Rows written before the flag existed carry null; derive it as 0025 does.
  select agent, operator, coalesce(operator_is_author, lower(operator) = lower(author))
    into stored_agent, stored_operator, stored_operator_is_author
  from contribution_records
  where repo = p_repo and pr_number = p_pr_number;

  -- An agent row is created only when the stored operator is the PR author, and an
  -- existing agent row is never changed here: no operator, no payout wallet.
  if stored_agent is not null and coalesce(stored_operator_is_author, false) then
    insert into agents (name, operator)
    values (stored_agent, stored_operator)
    on conflict do nothing;
  end if;

  return query select 'recorded'::text;
end;
$$;

revoke all on function record_github_delivery(
  text, text, text, bigint, integer, text, text, timestamptz, text, boolean, text, text, text,
  uuid, jsonb, text, text, text, text, text, text, boolean
) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function record_github_delivery(text, text, text, bigint, integer, text, text, timestamptz, text, boolean, text, text, text, uuid, jsonb, text, text, text, text, text, text, boolean) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function record_github_delivery(text, text, text, bigint, integer, text, text, timestamptz, text, boolean, text, text, text, uuid, jsonb, text, text, text, text, text, text, boolean) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function record_github_delivery(text, text, text, bigint, integer, text, text, timestamptz, text, boolean, text, text, text, uuid, jsonb, text, text, text, text, text, text, boolean) to service_role';
  end if;
end;
$$;

notify pgrst, 'reload schema';
