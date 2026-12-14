# Comment safety: what must exist before comments open (ORD-1736 item 3)

Drafted for the per-Hearth hats work (ORD-1703, PR c: the comment box gated on holding that
Hearth's hat). No hats PR for comments is open yet, so this is a docs file in its own PR.
Move it into the hats PR when that one opens. Nothing here is built; this is the bar.

## The rule

Comments do not open in any Hearth until all three are true:

1. Every comment has a Report button.
2. Someone is named as the handler of reports.
3. A reported comment is hidden until that person has looked at it.

(App Store guideline 1.2 asks for the same: a way to report, a way to block, and a timely
response.)

## 1. Report button

Reuse what Sparkz already has instead of building a second report path:

- `src/app/_components/ReportMenu.tsx` is the "..." menu on a Hearth and on each Spark.
  Put the same menu on each comment, with the existing reasons (spam, abuse, my work used
  without permission, something else).
- `POST /api/reports` (`src/app/api/reports/route.ts`) takes a signed-in reporter, one report
  per person per thing, same-site only. Add `comment` to its `target_type` values and to the
  `content_reports.target_type` check (a new migration). The reporter is always the session
  identity, never a body field.
- Block already exists (`user_blocks`): a viewer can block a commenter, and comments from
  blocked people are filtered the way Sparks are.

Signed-out viewers cannot report (the API answers 401 and the menu shows a sign-in link),
and signed-out viewers cannot comment either, so this loses nothing.

## 2. Who handles reports

Zaal and IMan, as admins, by default. They are the two entries in `ADMIN_FIDS` and
`ADMIN_ADDRESSES` in `src/lib/admin-identities.ts`. Reports land in the admin queue at
`/admin/pending` and go nowhere else (nothing is emailed or posted outside Sparkz). A Hearth
owner can already block a viewer from their own Hearth; they do not get the review queue.
If the handler list ever changes, it changes in `admin-identities.ts` and nowhere else.

## 3. What happens to a reported comment

- On the first report, the comment is hidden from everyone but its author and the admins,
  and shows "Hidden while it is reviewed" to the author. It is not deleted.
- An admin opens it in `/admin/pending` and picks one:
  - dismiss: the comment is shown again and the report is closed;
  - remove: the comment stays hidden for good, and the report is closed as reviewed.
- Hidden is the default so a bad comment is not on screen while it waits. The cost is that
  one false report hides a good comment for a while; the reviewer reads the queue first, and
  repeat false reporters can be blocked by the admins.
- Every hide, show and removal is recorded with who did it and when, so it can be checked.

## Tests to write with the build

- A signed-out viewer cannot report; a signed-in viewer can, once per comment.
- A reported comment is not returned to a normal viewer; it is returned to its author and to
  an admin.
- Dismiss shows it again; remove keeps it hidden.
- Only an admin can review; a Hearth owner and the reporter cannot.
- A wrong-hat or blocked viewer cannot comment (fail closed), as in ORD-1703.
