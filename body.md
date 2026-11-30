# Admin hub consolidates selected admin destinations and tools

## What

Replace the Profile admin dropdown with one Admin link to the consolidated admin hub. The hub consolidates the prior profile and hub menus: its shared destination list preserves their destinations except `/admin`, which is omitted because it would link to the hub itself, and adds `/audit`. This describes the prior menu destinations; it does not claim the hub contains every admin and debug tool.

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

The review was against commit `7832567af7dbb2384af933b21c876820c2c32413`. Fresh checks below were run in the checkout based on that commit; the only worktree edit for this response is this PR description (`body.md`), which does not affect the code checks.

- `npx tsc --noEmit` — exit 0.
- `npm test` — exit 0; 623 passed, 0 failed.
- `npm run lint` — exit 0.

## Notes

- No new dependencies, migrations, environment variables, repository settings, or hooks.
- Browser and Android verification were not performed.
