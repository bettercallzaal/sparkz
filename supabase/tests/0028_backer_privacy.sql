-- Behaviour test for migration 0028, run by scripts/check-migrations.sh on a throwaway
-- database. Every check raises on failure. The whole file is rolled back.
do $$
declare
  me uuid := '00000000-0000-4000-8000-000000000001';
  other uuid := '00000000-0000-4000-8000-000000000002';
  role_name text;
  f regprocedure := 'delete_person_accounts(jsonb, jsonb)'::regprocedure;
begin
  insert into accounts (id) values (me), (other);
  insert into account_identities (account_id, provider, subject)
  values (me, 'farcaster', '4321'), (me, 'email', 'me@example.com'), (other, 'github', '9');
  insert into backer_privacy (backer_id, private, public_number)
  values ('fid:4321', true, 3), ('acct:' || me, true, 3), ('acct:' || other, true, 4);

  -- A bad account id fails the call, and the setting deleted just before it comes back.
  begin
    perform delete_person_accounts('["fid:4321"]', '["not-an-id"]');
    raise exception 'a bad account id was accepted';
  exception when invalid_text_representation then null;
  end;
  assert (select count(*) from backer_privacy) = 3, 'a failed call deletes nothing';
  begin
    perform delete_person_accounts(null, '[]');
    raise exception 'a missing list was accepted';
  exception when invalid_parameter_value then null;
  end;

  perform delete_person_accounts(jsonb_build_array('fid:4321', 'acct:' || me), jsonb_build_array(me));
  assert (select array_agg(backer_id) from backer_privacy) = array['acct:' || other], 'only this person''s setting goes';
  assert (select array_agg(id) from accounts) = array[other], 'only this person''s account goes';
  assert (select array_agg(account_id) from account_identities) = array[other], 'their sign-ins go with it';

  -- Someone with no Sparkz account has a setting and no account.
  insert into backer_privacy (backer_id) values ('fid:77');
  perform delete_person_accounts('["fid:77"]', '[]');
  assert not exists (select 1 from backer_privacy where backer_id = 'fid:77'), 'a setting with no account goes too';

  assert not exists (
    select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = f and a.grantee = 0), 'everyone may run delete_person_accounts';
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      assert not has_function_privilege(role_name, f, 'execute'), role_name || ' may run delete_person_accounts';
      assert not has_table_privilege(role_name, 'backer_privacy', 'select, insert, update, delete'), role_name || ' may use backer_privacy';
      assert not has_sequence_privilege(role_name, 'backer_privacy_number_seq', 'usage, select, update'), role_name || ' may use the numbers';
    end if;
  end loop;
end;
$$;
