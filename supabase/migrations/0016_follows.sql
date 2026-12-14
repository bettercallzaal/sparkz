-- One-way follows. Friends are derived from a reciprocal pair; no wallet identity
-- is ever returned by these routes. All access goes through the verified-session API.
create table if not exists follows (
  follower_id text not null check (char_length(follower_id) between 5 and 64),
  followee_id text not null check (char_length(followee_id) between 5 and 64),
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);

create index if not exists follows_followee_idx on follows(followee_id, created_at desc);
alter table follows enable row level security;
notify pgrst, 'reload schema';
