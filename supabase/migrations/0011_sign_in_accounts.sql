-- Sign-in without crypto (ORD-1045 item 1): Sign in with Apple, Google, GitHub and an email
-- code, next to the Farcaster and wallet sign-in that already exist. Additive and safe to
-- re-run: three new tables, no existing table or row changes.
--
-- accounts: one row per Sparkz account that uses a non-crypto sign-in, or that linked one
-- to a Farcaster or wallet sign-in. Farcaster and wallet sessions that never link anything
-- get no row and keep working exactly as before (their identity is the FID or address).
--
-- account_identities: each way a person can sign in to one account. provider + subject is
-- unique, so one Google account (or email, or FID) belongs to at most one Sparkz account.
--   farcaster -> the FID as text      wallet -> the lowercased 0x address
--   apple, google, github -> the provider's stable user id ("sub" or numeric id)
--   email -> the lowercased address, deleted with the account (POST /api/account/delete)
--
-- email_sign_in_codes: the one-time email code while it is waiting to be typed. Keyed by
-- an HMAC of the email (never the email itself), holds only an HMAC of the code, expires
-- after 10 minutes, and is deleted on use or after 5 wrong tries.
--
-- RLS on, no anon policies: all access goes through validated server routes, like every
-- other table.

create table if not exists accounts (
  id          uuid primary key,
  created_at  timestamptz not null default now()
);

create table if not exists account_identities (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references accounts(id) on delete cascade,
  provider    text not null check (provider in ('farcaster','wallet','apple','google','github','email')),
  subject     text not null check (char_length(subject) between 1 and 320),
  created_at  timestamptz not null default now(),
  constraint account_identities_provider_subject_unique unique (provider, subject)
);

create index if not exists account_identities_account_idx on account_identities(account_id);

create table if not exists email_sign_in_codes (
  email_hash  text primary key check (char_length(email_hash) between 32 and 128),
  code_hash   text not null check (char_length(code_hash) between 32 and 128),
  attempts    integer not null default 0 check (attempts >= 0),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

alter table accounts enable row level security;
alter table account_identities enable row level security;
alter table email_sign_in_codes enable row level security;

-- Tell the Supabase API layer (PostgREST) to reload its schema cache, as 0008 to 0010 do.
-- On Neon nothing listens and the notify is a no-op.
notify pgrst, 'reload schema';
