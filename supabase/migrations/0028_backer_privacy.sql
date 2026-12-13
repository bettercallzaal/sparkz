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

notify pgrst, 'reload schema';
