# Record and display recent public repository contributions

## What

Adds `/fractal/latest`, a seven-day view of merged public repository work grouped by operator. The GitHub webhook records merged PRs against immutable repository IDs, removes contribution records when a repository becomes private or is deleted, backfills legacy rows on rename, and uses the verified `publicized` event time as a cutoff so older contributions do not return after republication.

## Added, changed, removed

- Add `/fractal/latest` and grouping/filter helpers for recent public contributions.
- The helper tests cover grouping and filter behavior; page rendering is not directly tested.
- Update the GitHub webhook and regression tests for repository identity, rename backfill, revocation, republication, delayed deliveries, and signature validation.
- Extend blocked-owner lookup so this page surfaces lookup failures instead of rendering blocked owners' contributions.

## Which gate(s) does it serve

- [x] Helps someone earn, participate, or distribute
- [x] We can measure whether it worked
- [x] Strengthens the Hearth's proprietary data
- [x] Testable with a real project within 30 days
- [ ] Internal (docs, refactor, infra) - no gate needed

## Security

- GitHub webhook requests require a valid `x-hub-signature-256`; tests cover bad signatures for pull request and repository deliveries.
- Webhook and repository payloads are parsed with Zod. Private PR details are not stored, and contribution writes use the server-only service client.
- Repository revocation is enforced both during webhook processing and on the public read. The public read also enforces the republication cutoff, including for a contribution write that finishes after cleanup.
- `/fractal/latest` excludes revoked or pre-republication repository contributions, unresolved or nonpublic Hearths, and blocked owners. A block-list read failure surfaces as an error.
- Bounty links render only when they use HTTPS.

## Verify

- `npx tsc --noEmit` (exit 0).
- `npm test` (exit 0; 643 passed, 0 failed).

## Notes

- No migration, dependency, or environment-variable change is included in this branch.
- Enable the **Repository** event on the GitHub webhook so `renamed`, `privatized`, `publicized`, and `deleted` deliveries reach this route.
