-- ORD-1710: "show me as a backer". One row per person who has said yes or no; no row means
-- the default (shown for a new boost, and for an older boost only where the Farcaster
-- identity is already public). person_id is the same text hearth_backers.backer_id holds
-- ("fid:<n>", a lower-cased 0x address or "acct:<id>"). Only a yes/no lives here, never a
-- name, an address or an email.
create table if not exists backer_display (
  person_id       text primary key check (char_length(person_id) between 5 and 64),
  show_as_backer  boolean not null,
  updated_at      timestamptz not null default now()
);

alter table backer_display enable row level security;

notify pgrst, 'reload schema';
