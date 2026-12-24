# ORD-1999: ZAO Newsletter Hearth, each edition a Spark

## What exists
A Spark has kind (moment, token, nft, bounty, event) and status (planned, live, ended, cancelled). Only a Hearth owner or admin lights one: POST /api/sparks, gated by requireHearthOwner. The list was ordered by created_at.

## Field change (migration 0027, applied to Production when this PR merges: .github/workflows/db.yml)
- sparks.occurred_at timestamptz not null, default now(). Existing rows are set to created_at, so their order does not change.
- Index sparks(hearth_id, occurred_at desc).
- POST and PATCH accept occurred_at (ISO datetime). It may be in the past. Omitted on POST: now.
- GET orders by occurred_at, newest first. Today's Sparks behave as before.
- No new roles. Same owner or admin gate.

## Form (existing "Light a Spark" form on the Hearth settings page)
`Kind [Moment]  Title [____]  Link [https://]  Date [2024-03-01] (optional, may be past)  [x] Live now  [Light it]`

The Hearth page shows each Spark's date.

## Hearth
Create "ZAO Newsletter" through the existing flow, owned by Zaal. Not part of this PR.

## Backfill (scripts/backfill-newsletter-sparks.mjs)
- Source: Paragraph public API for publication thezao, paged by cursor. Title, slug, publish date only.
- Keeps posts titled "Year of the ZABAL ...". Each becomes kind moment, status ended, link https://paragraph.com/@thezao/<slug>, occurred_at = publish date.
- Default is a dry run: prints the list, writes nothing, needs no env.
- `--apply --slug=<hearth-slug>` inserts, skipping links already on the Hearth (idempotent). Writes to the production Neon database (SPARKZ_DATABASE_URL, the same variable scripts/backfill-pr-records.mjs uses). Run only on Zaal's go, after migration 0027 is applied.
