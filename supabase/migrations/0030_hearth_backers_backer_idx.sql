-- 0030: an index on hearth_backers(backer_id). Looking up everything one person backed
-- (profile, privacy and account-delete paths) filtered on backer_id with no index to use;
-- the existing indexes lead with hearth_id or provider. Safe to re-run.
create index if not exists hearth_backers_backer_idx on hearth_backers(backer_id);
