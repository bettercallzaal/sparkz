**HOLD — do not merge until migration 0013 has been run on a scratch Neon branch and the result is cited here. Confirm the `hold` label before merge.**

## What
Records merged public-repository pull requests and their declared operator/agent provenance. The privacy filter applies to new deliveries when the target GitHub repository is marked private.

## Added, changed, removed
- `src/app/api/webhooks/github/route.ts`: validate and record merged pull request deliveries; agent rows are keyed by operator and name.
- `src/app/api/webhooks/github/route.test.ts`: regression coverage for webhook validation, privacy, provenance, payout-wallet preservation, upserts, and errors.
- `supabase/migrations/0013_agents_per_operator.sql`: replace name-only uniqueness with `(operator, name)`; migration 0013 scratch Neon run: **pending, no result to cite**.

## Which gate(s) does it serve
- [ ] Helps someone earn, participate, or distribute
- [x] We can measure whether it worked: merged PRs and declared provenance are recorded.
- [x] Strengthens the Hearth's contribution data.
- [x] Testable with a real project within 30 days.

## Security
- Webhook caller: GitHub HMAC SHA-256 signature is checked before payload handling (`route.ts`, `validSignature`); bad-signature test returns 401.
- Payload: Zod validates the webhook payload (`route.ts`, `payloadSchema`). This webhook is not a browser write route and does not use session identity; operator is an unverified PR-body label or author fallback (`route.ts`, operator comments).
- Database errors return 500 (`route.ts`; `returns 500 when agent upsert fails`).
- The service client is server-side; this change adds no response fields, secrets, public read route, dependency, or environment variable.
- User-supplied URLs are parsed from the PR body; they are stored as metadata and are not rendered by this route.

## Verify
- This checkout is pinned at HEAD `42406b2aa68e0379d54b2796148304b3aa7bcddf`; its diff contains four files: this body, the webhook route, its test file, and migration 0013.
- Code inspection: the agent upsert sends `name`, `operator`, and `updated_at` only (`src/app/api/webhooks/github/route.ts`); the wallet-preservation regression test asserts the existing `0xVERIFIED` value remains (`src/app/api/webhooks/github/route.test.ts`).
- At the pinned checkout, `npx tsc --noEmit` exited 0 and `npm test` exited 0 (629 passed, 0 failed).
- Scratch Neon migration run: pending; no scratch Neon connection is configured in this checkout. The migration has not been run here. The `hold` label also remains unconfirmed; GitHub API access was unavailable.

## Notes
The operator value is not verified identity. The privacy filter applies to new deliveries targeting repositories marked private; it does not remove older stored records. Migration 0013 replaces name-only uniqueness with `(operator, name)`. Do not merge until the scratch Neon run is cited and the `hold` label is confirmed.
