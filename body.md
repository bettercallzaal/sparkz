# Admin hub links selected destinations and provides admin tools

## What

Replace the Profile admin dropdown with one Admin link to the admin hub. Its shared destination list preserves the prior profile and hub menu destinations except `/admin`, which is omitted because it would link to the hub itself, and adds `/audit`. The Empire link opens the Empire page; deploy actions remain on that page. This describes selected menu destinations and tools, not every admin or debug tool. The Tools section renders nothing until viewer lookup is ready, then shows tools to real admins and `Admins only.` to non-admin viewers.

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

Checks below were run against code head `db556d072b9f353f1138cba6a7f1808dfd425bff`. The current worktree change is limited to this PR description.

- `npx tsc --noEmit` — exit 0 at code head `db556d072b9f353f1138cba6a7f1808dfd425bff`.
- `npm test` — exit 0 at code head `db556d072b9f353f1138cba6a7f1808dfd425bff`; 623 passed, 0 failed, 0 skipped.

The test's extensionless relative import is resolved by `scripts/test/resolve-ts.mjs`, which retries local imports with `.ts`, `.tsx`, and `/index.ts`; the project typecheck also accepts the extensionless import.

## Notes

- No new dependencies, migrations, environment variables, repository settings, or hooks.
- Browser and Android verification were not performed.
