-- ORD-1710, Zaal 10 Dec 2026: backer names show by default. A person who turns on
-- "private backer" shows as "user #N" instead. N is a stable number per person, never a
-- wallet or FID. The key is the same identity stored in hearth_backers.backer_id; one
-- person's several ids (fid, wallet, account) share one number. Only the server service
-- client reads or writes this table; there are deliberately no client policies.
create sequence if not exists backer_privacy_number_seq;

create table if not exists backer_privacy (
  backer_id      text primary key check (char_length(backer_id) between 1 and 255),
  private        boolean not null default false,
  public_number  bigint not null default nextval('backer_privacy_number_seq'),
  updated_at     timestamptz not null default now()
);

create index if not exists backer_privacy_number_idx on backer_privacy(public_number);
alter table backer_privacy enable row level security;

-- Deleting a person's data ends here: their private setting and their accounts go in one
-- step. The accounts are how a person's ids are found, so if only one half went, a private
-- person could show by name, or a row could stay behind that no retry finds. Sign-in
-- identities go with their account (cascade, 0011). Both lists are JSON because the Neon
-- client sends a list argument as JSON text.
create or replace function delete_person_accounts(
  p_backer_ids jsonb,
  p_account_ids jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_backer_ids is null or jsonb_typeof(p_backer_ids) <> 'array'
     or p_account_ids is null or jsonb_typeof(p_account_ids) <> 'array' then
    raise exception 'delete_person_accounts needs two JSON lists' using errcode = '22023';
  end if;
  delete from backer_privacy b
  where b.backer_id in (select jsonb_array_elements_text(p_backer_ids));
  delete from accounts a
  where a.id in (select e::uuid from jsonb_array_elements_text(p_account_ids) e);
end;
$$;

revoke all on function delete_person_accounts(jsonb, jsonb) from public;
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on table backer_privacy from %I', r);
      execute format('revoke all on sequence backer_privacy_number_seq from %I', r);
      execute format('revoke all on function delete_person_accounts(jsonb, jsonb) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function delete_person_accounts(jsonb, jsonb) to service_role';
  end if;
end;
$$;

notify pgrst, 'reload schema';
