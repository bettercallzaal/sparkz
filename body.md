## What

Replace the Profile admin dropdown with one Admin link to the consolidated admin hub. The shared hub list contains the prior profile and hub destinations, omits `/admin` itself as a self-link, and adds `/audit`.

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

Not applicable: this change does not touch `src/app/api`, `src/lib/auth.ts`, `src/lib/session.ts`, or a migration. The admin links remain navigable from the hub for non-admin viewers; `Admins only.` gates the Tools section. Server routes retain their own authorization checks. Empire deployment uses Hearth-owner authorization (or operator authorization), not a blanket admin-only check (`src/app/api/empire/deploy/route.ts:22-34`, `src/app/api/empire/deploy/code/route.ts:24`).

## Verify

- Head reviewed: `5b81ee7f4ff7ce4fb5803c9df9012a829c0d3fa6`.
- `npx tsc --noEmit` — exit 0.
- `npm test` — exit 0; 623 passed, 0 failed.
- `npx eslint src/lib/admin-links.ts src/lib/admin-links.test.ts src/app/admin/page.tsx src/app/_components/AdminTools.tsx src/app/profile/page.tsx` — exit 0.

## Notes

- No new dependencies, migrations, environment variables, repository settings, or hooks.
- Browser and Android verification were not performed.
