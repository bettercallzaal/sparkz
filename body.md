# Admin hub links selected destinations and two tools (ORD-1125)

## What

Replace the Profile admin dropdown with one Admin link to the admin hub. Its shared destination list preserves the prior profile and hub menu destinations except `/admin`, which is omitted because it would link to the hub itself, and adds `/audit`. The hub links seven selected destinations and shows two tools; it does not expose every admin or debug tool. In the Tools section, pending viewer lookup renders nothing, real admins see the tools, and resolved non-admin viewers see `Admins only.` The Empire link opens the tokenless Empire treasury flow; deployment endpoints authorize the Hearth owner or an operator, rather than requiring admin status for every caller.

## Added, changed, removed

- Added `src/lib/admin-links.ts` for the shared destination list and `src/lib/admin-links.test.ts` for destination and page checks.
- Added `src/app/_components/AdminTools.tsx` to move the view-as switcher and one-time setup into the hub's Tools section.
- Updated `src/app/admin/page.tsx` to render the shared destination links and Tools section.
- Updated `src/app/profile/page.tsx` to show one Admin link instead of the profile dropdown.
- No files removed.

## Which gate(s) does it serve

- [ ] Helps someone earn, participate, or distribute
- [ ] We can measure whether it worked
- [ ] Strengthens the Hearth's proprietary data
- [ ] Testable with a real project within 30 days
- [x] Internal (docs, refactor, infra) - no gate needed

## Security

Not applicable: this change does not touch `src/app/api`, `src/lib/auth.ts`, `src/lib/session.ts`, or a migration. The admin links remain navigable from the hub for non-admin viewers. Once viewer state is ready, non-admin sessions see `Admins only.` in place of the Tools section; while viewer state is not ready, the component renders nothing. Server routes retain their own authorization checks. Empire deployment uses Hearth-owner authorization (or operator authorization), not a blanket admin-only check (`src/app/api/empire/deploy/route.ts:22-34`, `src/app/api/empire/deploy/code/route.ts:24`).

## Verify

The code checked out for this review is head `2ac7f0ea481a1cfc6959e295c0a18b0aabd9ed0a`. The following checks were run against that code head; this body documents the results, and its title and claims were checked against the implementation at that head.

- `npx tsc --noEmit` — exit 0.
- `npm test` — exit 0: 623 passed, 0 failed, 0 skipped.

The Profile change removes 35 lines and adds 2, for a net reduction of 33 lines. The focused destination test checks the exact destinations, duplicate hrefs, labels, descriptions, and page paths. `scripts/test/resolve-ts.mjs` retries local extensionless imports with `.ts`, `.tsx`, and `/index.ts` during `npm test`.

## Notes

- No new dependencies, migrations, environment variables, repository settings, or hooks.
- Browser and Android verification were not performed.


---

# Record and display recent public repository contributions

## What

Extends PR #484 for ORD-1182 job 3: `/fractal/latest` is a seven-day view of merged public repository work grouped by operator. The GitHub webhook records merged PRs against immutable repository IDs, removes contribution records when a repository becomes private or is deleted, backfills legacy rows on rename, and uses the GitHub `public` event time as a cutoff so older contributions do not return after republication.

Interim display rule, pending Zaal's answer: `/fractal/latest` and every contribution-record view/output show nicknames or Farcaster names only; records without an explicit display name are suppressed, address-only identities are suppressed, and wallet strings are removed from displayed record fields. Payout wallets are populated only through an unambiguous wallet identity linked to the GitHub account during backfill, never from a PR body claim.

## Added, changed, removed

- Add `/fractal/latest` and grouping/filter helpers for recent public contributions.
- The helper tests cover grouping and filter behavior; page rendering is not directly tested.
- Update the GitHub webhook and regression tests for repository identity, rename backfill, revocation, republication, delayed deliveries, and signature validation.
- Extend blocked-owner lookup so this page surfaces lookup failures instead of rendering blocked owners' contributions, with stable pagination beyond 500 rows.
- Migration 0014 adds non-code work and 0015 tracks repository contribution access; PR #482 owns 0013.
- The explicit PR backfill now writes the same immutable GitHub repository ID and public visibility consumed by the card, re-keys legacy rows without duplicate cards, and targets the `(operator, name)` agent key from 0013. Run it only after migrations 0013–0015 are present on the target Neon branch.

## Which gate(s) does it serve

- [x] Helps someone earn, participate, or distribute
- [x] We can measure whether it worked
- [x] Strengthens the Hearth's proprietary data
- [x] Testable with a real project within 30 days
- [ ] Internal (docs, refactor, infra) - no gate needed

## Security

- GitHub webhook requests require a valid `x-hub-signature-256`; tests cover bad signatures for pull request, repository and public-event deliveries.
- Webhook and repository payloads are parsed with Zod. Private PR details are not stored, and contribution writes use the server-only service client.
- Repository revocation is enforced both during webhook processing and on the public read. The public read also enforces the republication cutoff, including for a contribution write that finishes after cleanup.
- `/fractal/latest` excludes revoked or pre-republication repository contributions, unresolved or nonpublic Hearths, and blocked owners. A block-list read failure surfaces as an error.
- Bounty links render only when they use HTTPS.

## Verify

- Verified on code head `f39a93f`: `npm test` — 693 passed, 0 failed, 0 skipped; `npm run build` — exit 0, including TypeScript and static route generation; `npm run lint` — exit 0 with 7 warnings and 0 errors.
- The full test suite includes redaction checks for EVM, Solana and Bitcoin address formats, and a webhook test proving PR-body payout-wallet claims do not update a verified agent wallet.
- GitHub Actions and Vercel passed on pushed head `724c7f2`: build 2m33s, tests 1m20s, migrations 21s, and deployment completed.

## Notes

- Migration numbering re-checked 2026-12-02: main contains 0001–0012; open PR #482 owns 0013; this PR #484 owns 0014–0015; 0016 is next free. Re-check on the day any migration is created or applied. No migration was applied; scratch Neon verification remains required before merge, so this PR stays HOLD.
- Configure the GitHub webhook for both **Repository** and **Public** events so rename/private/delete and private-to-public deliveries reach this route.
