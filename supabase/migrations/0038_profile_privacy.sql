-- ORD-1176 profile privacy. A person (the same text id as follows, user_blocks and
-- hearth_backers: "fid:<n>", a lowercased 0x address, or "acct:<uuid>") can set a
-- nickname and choose who sees their profile and each of their wallets: public,
-- friends (mutual follows, migration 0016) or private.
--
-- A profile starts Public (Zaal, 10 Dec 2026: Sparkz is not private by default) and every
-- wallet starts Private. A person with no row here has no nickname and shows no wallet.
-- Rows are written lazily the first time a person saves.
-- Only the server reads these tables (service role, through /api/profile/privacy and
-- lib/profile-privacy-server.ts); RLS is on with no anon or authenticated policies.

create table if not exists profiles (
  person_id text primary key check (char_length(person_id) between 5 and 64),
  nickname text check (nickname is null or char_length(nickname) between 2 and 32),
  -- How the nickname reads (nicknameKey in lib/profile-privacy.ts): no case or separators,
  -- and look-alike letters and digits as one.
  nickname_key text,
  visibility text not null default 'public' check (visibility in ('public', 'friends', 'private')),
  updated_at timestamptz not null default now(),
  check ((nickname is null) = (nickname_key is null))
);

-- One person cannot take a name that reads like another's.
create unique index if not exists profiles_nickname_key_idx
  on profiles (nickname_key) where nickname_key is not null;

create table if not exists wallet_visibility (
  person_id text not null check (char_length(person_id) between 5 and 64),
  address text not null check (address ~ '^0x[0-9a-f]{40}$'),
  visibility text not null default 'private' check (visibility in ('public', 'friends', 'private')),
  updated_at timestamptz not null default now(),
  primary key (person_id, address)
);

alter table profiles enable row level security;
alter table wallet_visibility enable row level security;
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on table profiles, wallet_visibility from %I', r);
    end if;
  end loop;
end;
$$;
notify pgrst, 'reload schema';
