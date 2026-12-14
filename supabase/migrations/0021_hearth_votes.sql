-- Hearth governance record (ORD-1721, ORD-1743): a proposal to approve a Hearth, the 7-day
-- Yes/No votes on it, and the result. Written only by the verified-session API (service role);
-- RLS is on with no client policies, like follows and admin_settings. The public record is
-- served by GET /api/hearth-votes, which hides wallet addresses and voter identities.
-- Not applied automatically: a human runs this migration.
create table if not exists hearth_proposals (
  id uuid primary key default gen_random_uuid(),
  hearth_id uuid not null references hearths(id) on delete cascade,
  proposed_by text not null check (char_length(proposed_by) between 5 and 80),
  status text not null default 'proposed'
    check (status in ('proposed','voting','passed','not_passed','vetoed')),
  -- Set when voting opens. closes_at is opens_at plus 7 days.
  opens_at timestamptz,
  closes_at timestamptz,
  -- OG turnout floor in force for this vote, copied here so the record is self-contained.
  turnout_floor integer not null default 1000 check (turnout_floor >= 0),
  -- The final count, written once when the vote closes or is vetoed.
  result jsonb,
  decided_at timestamptz,
  veto_reason text check (veto_reason is null or char_length(veto_reason) between 5 and 500),
  vetoed_by text,
  created_at timestamptz not null default now(),
  constraint hearth_proposals_veto_needs_reason
    check ((status = 'vetoed') = (veto_reason is not null))
);

-- One live proposal (proposed or voting) per Hearth.
create unique index if not exists hearth_proposals_one_live_idx
  on hearth_proposals(hearth_id) where status in ('proposed','voting');
create index if not exists hearth_proposals_hearth_idx on hearth_proposals(hearth_id, created_at desc);

create table if not exists hearth_votes (
  id bigint generated always as identity primary key,
  proposal_id uuid not null references hearth_proposals(id) on delete cascade,
  -- One vote per signed-in person: "fid:<n>", a lowercased address, or "acct:<id>".
  voter_id text not null check (char_length(voter_id) between 5 and 80),
  -- The verified wallet the weight was read from. A second identity on the same wallet
  -- cannot vote twice.
  wallet text not null check (wallet ~ '^0x[0-9a-f]{40}$'),
  choice text not null check (choice in ('yes','no')),
  -- Balances read onchain (read-only) at the moment the vote was recorded.
  og numeric(30,6) not null check (og >= 0),
  zor numeric(30,6) not null check (zor >= 0),
  created_at timestamptz not null default now(),
  unique (proposal_id, voter_id),
  unique (proposal_id, wallet)
);
create index if not exists hearth_votes_proposal_idx on hearth_votes(proposal_id, created_at);

alter table hearth_proposals enable row level security;
alter table hearth_votes enable row level security;
notify pgrst, 'reload schema';
