-- The key is the same identity stored in hearth_backers.backer_id for boosts.
CREATE TABLE IF NOT EXISTS backer_visibility (
  backer_id text PRIMARY KEY,
  show_as_backer boolean,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE backer_visibility ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';
