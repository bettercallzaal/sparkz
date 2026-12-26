-- Device tokens for signed-in Sparkz users. Token values are private and only the
-- server service client reads/writes this table; there are deliberately no client policies.
create table if not exists push_device_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null check (char_length(user_id) between 1 and 255),
  token       text not null check (char_length(token) between 1 and 4096),
  platform    text not null check (platform in ('ios','android')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint push_device_tokens_token_unique unique (token)
);

create index if not exists push_device_tokens_user_idx on push_device_tokens(user_id);
alter table push_device_tokens enable row level security;

notify pgrst, 'reload schema';
