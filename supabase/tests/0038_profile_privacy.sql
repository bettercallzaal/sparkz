-- Behaviour test for migration 0038, run by scripts/check-migrations.sh on a throwaway
-- database. Every check raises on failure. The whole file is rolled back.
do $$
declare
  t text; r text;
begin
  insert into profiles (person_id, nickname, nickname_key) values ('fid:1', 'Zed 0', 'zedo');
  assert (select visibility from profiles where person_id = 'fid:1') = 'public', 'a profile starts Public';
  begin
    insert into profiles (person_id, nickname, nickname_key) values ('fid:2', 'zed o', 'zedo');
    raise exception 'two people have a name that reads the same';
  exception when unique_violation then null;
  end;
  begin
    insert into profiles (person_id, nickname) values ('fid:3', 'Ann');
    raise exception 'a nickname was saved without its key';
  exception when check_violation then null;
  end;
  insert into profiles (person_id) values ('fid:4'), ('fid:5');
  insert into wallet_visibility (person_id, address) values ('fid:4', '0x' || repeat('ab', 20));
  assert (select visibility from wallet_visibility where person_id = 'fid:4') = 'private', 'a wallet starts Private';

  foreach t in array array['profiles', 'wallet_visibility'] loop
    foreach r in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = r) then
        assert not has_table_privilege(r, t, 'select, insert, update, delete'), r || ' may use ' || t;
      end if;
    end loop;
  end loop;
end;
$$;
