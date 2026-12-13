# Partner token: trust and rotation

The SONGCHAINN partner token (`SPARKZ_SONGCHAINN_TOKEN`) is the one secret Sparkz shares
with another company's server. This page says what it can do, what it cannot, and when
it is changed. Code: `src/lib/partner-songchainn.ts`, routes under
`src/app/api/partners/songchainn/`.

## What the token is trusted to do

songchainn.xyz's server sends it in the `x-sparkz-partner-token` header to:

- open one creator Hearth per artist it has verified (idempotent on `artist_id`), with an
  optional owner wallet,
- on a Hearth it opened before (found by `artist_id`), fill an owner wallet, bio or
  picture that is still empty, approved Hearths included, and
- light Sparks on the songchainn Hearth and on the Hearths it opened.

## What it cannot do

- It is not admin and never passes `isAdmin()`.
- It cannot approve a Hearth: partner Hearths open as `review: "pending"` and only Zaal
  approves them.
- It cannot launch a token or touch any Hearth that is not the songchainn Hearth or
  marked `metadata.partner: "songchainn"`.
- It does not replace an owner wallet that is already set. The check and the write are two
  steps, so two calls racing on a Hearth with no owner can each set one; the last write
  wins. Making the update conditional on the wallet still being empty would close that.
- Links it writes must be `https://songchainn.xyz` pages.

## What a leaked token would allow

Anyone holding it could:

- open pending Hearths in SONGCHAINN's name;
- set themselves as the owner wallet of any SONGCHAINN Hearth that has none yet, approved
  ones included, and fill an empty bio or picture there;
- light Sparks on SONGCHAINN Hearths. Partner Sparks are created live, and
  `GET /api/sparks?slug=` serves a Hearth's live Sparks without checking the Hearth's
  review, so they are readable by slug even while the Hearth is pending.

Closed gap (ORD-1374 item 1, sparkz PR 516, merged 3 Dec 2026): an Empire deploy is refused
for any Hearth whose review is not approved, partner Hearths included, so the owner wallet on
a pending partner Hearth cannot deploy a live Empire before Zaal approves it.

## Rules for the value

- At least 32 characters; shorter values are refused, so the routes answer 401.
  Generate with `openssl rand -hex 32`.
- Server-only on both sides: a Vercel env var here, a server secret at SONGCHAINN. Never
  in a repo, a chat, a ticket or a browser bundle.
- One value per partner. A second partner gets its own variable and its own scoped
  routes, never this one.

## Rotation schedule

- Every 90 days at the latest, counted from the last rotation. The first is due by
  Tuesday 2 March 2027 (90 days from 2 December 2026, when the token was introduced).
- At once, out of schedule, when: a SONGCHAINN engineer with access leaves, the value
  is seen anywhere it should not be, or unexpected partner Hearths or Sparks appear.

## How to rotate

Sparkz reads one value, so there is a short window where the old one stops working.
Agree a time with SONGCHAINN first.

1. Generate the new value.
2. Send it to SONGCHAINN through a secret-sharing channel they accept (never plain chat).
3. At the agreed time, Zaal sets it in Vercel: Project sparkz, Settings, Environment
   Variables, edit `SPARKZ_SONGCHAINN_TOKEN` for Production, save, then redeploy the
   latest Production deployment. SONGCHAINN switches their side at the same time.
4. Check: one partner call from SONGCHAINN succeeds, and a call with the old value gets 401.
5. Note the date of the rotation in the Agent orders row that tracks it.

To revoke without a replacement, delete the variable and redeploy: every partner route
then answers 401.

## Later

If the swap window becomes a problem, the code can accept a second variable during a
rotation (old and new both valid for a day), the way the agent token moved from
`SPARKZ_ADMIN_TOKEN` to `SPARKZ_AGENT_TOKEN`. Not built yet.
