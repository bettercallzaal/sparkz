# Record and display recent public repository contributions

## What

Adds `/fractal/latest`, a seven-day view of merged public repository work grouped by operator. The GitHub webhook records merged PRs against immutable repository IDs, removes contribution records when a repository becomes private or is deleted, backfills legacy rows on rename, and resumes recording only merges made after a verified publicized event.

## Added, changed, removed

- Add `/fractal/latest` and its helper/tests for grouping and rendering recent contribution records.
- Update the GitHub webhook and tests for repository identity, rename backfill, revocation, republication, and stale deliveries.
- Add migrations 0013–0015: per-operator agent identity, contribution metadata columns, and repository contribution access state. Migration 0014 adds nullable columns; migration 0015 adds nullable `repo_id`, its index, and the RLS-enabled access table.

## Which gate(s) does it serve

- [x] Helps someone earn, participate, or distribute
- [x] We can measure whether it worked
- [x] Strengthens the Hearth's proprietary data
- [x] Testable with a real project within 30 days
- [ ] Internal (docs, refactor, infra) - no gate needed

## Security

- GitHub webhook requests require a valid `x-hub-signature-256` (`src/app/api/webhooks/github/route.ts:35-40, 54-59`); tests cover bad signatures and unsigned repository events (`src/app/api/webhooks/github/route.test.ts`, “bad signature is rejected with 401” and “unsigned repository events cannot revoke contribution records”).
- Webhook and repository payloads are parsed with Zod (`route.ts:10-34, 68-69, 115-117`). Contribution writes use the server-only service client; private PR details are not stored (`route.ts:122-137, 156-158`).
- Repository visibility and revocation state are checked before recording (`route.ts:95-105, 126-155`). Private, deleted, and stale pre-republication deliveries do not create public contribution rows; verified publicized events reopen recording (`route.ts:85-93, 148-155`).
- The latest page excludes contributions from blocked owners, unresolved or nonpublic Hearths, and revoked repositories; database read failures surface as errors (`src/app/fractal/latest/page.tsx:25-63`).
- Bounty links require HTTPS when rendered (`src/lib/safe-href.ts:5-11`, `src/app/fractal/latest/page.tsx:95-99`).

## Verify

- `npx tsc --noEmit` (exit 0).
- `npm test` (exit 0; 640 passed, 0 failed).

## Notes

- Applying migrations 0013–0015 to Production is gated on Zaal's approval. The database workflow applies pending migrations when a migration-bearing change reaches `main`.
- After approval and rollout, enable the **Repository** event on the GitHub webhook so `renamed`, `privatized`, `publicized`, and `deleted` deliveries reach this route. Until then, the repository lifecycle handling is not active.
- No new dependency or environment variable is introduced.
