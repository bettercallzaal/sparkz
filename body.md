**HOLD — do not merge until migration 0013 has been run on a scratch Neon branch and the result is cited here. Confirm the `hold` label before merge.**

## What
Records merged public-repository pull requests and their declared operator/agent provenance. The webhook ignores new deliveries whose target repository is marked private.

## Added, changed, removed
- `src/app/api/webhooks/github/route.ts`: validate and record merged pull request deliveries; agent rows are keyed by operator and name.
- `src/app/api/webhooks/github/route.test.ts`: regression coverage for webhook validation, privacy, provenance, payout-wallet preservation, upserts, and errors.
- `supabase/migrations/0013_agents_per_operator.sql`: replace name-only uniqueness with `(operator, name)`; migration 0013 scratch Neon run: **pending, no result to cite**.

## Security
- Webhook caller: GitHub HMAC SHA-256 signature is checked before payload handling (`route.ts`, `validSignature`); bad-signature test returns 401.
- Payload: Zod validates the webhook payload (`route.ts`, `payloadSchema`). This webhook is not a browser write route and does not use session identity; operator is an unverified PR-body label or author fallback (`route.ts`, operator comments).
- Database errors return 500 (`route.ts`; `returns 500 when agent upsert fails`).
- The service client is server-side; this change adds no response fields, secrets, public read route, dependency, or environment variable.
- User-supplied URLs are parsed from the PR body; they are stored as metadata and are not rendered by this route.

## Verify
- At reviewed HEAD `942e07b5e8fa91a780f8539078119b56b3534fbe`, the route test file contains 11 test cases (seven added by the diff, as counted in review). The webhook agent upsert supplies only `name`, `operator`, and `updated_at`; it does not write `payout_wallet`. The payout-wallet regression test confirms the existing `0xVERIFIED` value is preserved.
- On the corrected working tree: `npx tsc --noEmit` exited 0; `npm test` exited 0 (629 passed, 0 failed).
- Scratch Neon migration run and `hold` label: pending confirmation outside this checkout.

## Notes
The operator value is not verified identity. Migration 0013 changes the uniqueness constraint and is not additive in the sense of retaining the old name-only constraint. Do not merge until the scratch Neon run is cited and the `hold` label is confirmed.
