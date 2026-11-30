# Consolidate selected admin destinations and two tools

## What

Replace the Profile admin dropdown with one Admin link to the admin hub. Its shared destination list preserves the prior profile and hub menu destinations except `/admin`, which is omitted because it would link to the hub itself, and adds `/audit`. The Empire link opens the tokenless Empire treasury flow; it does not open a token deployment flow. The hub consolidates these selected destinations and two tools; it does not include every admin or debug tool. In the Tools section, pending viewer lookup renders nothing, real admins see the tools, and resolved non-admin viewers see `Admins only.`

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

Checks below were run in this checkout at base head `bd6822fb057685a4ddec945cb67ff169bf2d76c0`, with the uncommitted changes listed above. The earlier run was against code head `b2e492ef78437ac73fe8e1e20e7a9fee439856d5`; it passed typecheck and had one flaky tampered-session assertion fail in `src/lib/account-session.test.ts`. That assertion now changes the MAC deterministically.

- `npx tsc --noEmit` — exit 0.
- `npm run lint` — exit 0.
- `npm test` — exit 0: 623 passed, 0 failed, 0 skipped.

The focused destination test checks the exact destinations, duplicate hrefs, labels, descriptions, and page paths. `scripts/test/resolve-ts.mjs` retries local extensionless imports with `.ts`, `.tsx`, and `/index.ts` during `npm test`.

## Notes

- No new dependencies, migrations, environment variables, repository settings, or hooks.
- Browser and Android verification were not performed.
