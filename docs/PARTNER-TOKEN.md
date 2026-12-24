# Partner token: trust and rotation

The SONGCHAINN partner token (`SPARKZ_SONGCHAINN_TOKEN`) is the one secret Sparkz shares
with another company's server. This page says what it can do, what it cannot, and when
it is changed. Code: `src/lib/partner-songchainn.ts`, routes under
`src/app/api/partners/songchainn/`.

## Which Hearths it reaches

A SONGCHAINN Hearth, in this page, is any of these:

- SONGCHAINN's own Hearth, opened by hand;
- a Hearth the partner opened;
- an existing Hearth an admin linked to a SONGCHAINN artist
  (`POST /api/admin/partner-link`, which sets `metadata.partner` and
  `metadata.songchainn_artist_id`). Linking keeps the Hearth's review state and owner, so
  the token works on a linked Hearth exactly as on one the partner opened, approved or not.

## What the token is trusted to do

The token is used in both directions, in the `x-sparkz-partner-token` header.

songchainn.com's server sends it to Sparkz, on three routes:

- `POST /api/partners/songchainn/hearths`: open one creator Hearth per artist it has
  verified (idempotent on `artist_id`), with an optional owner wallet. On a Hearth it
  opened before, or one an admin linked (both found by `artist_id`), it fills an owner
  wallet, bio, picture or parent Hearth that is still empty, approved Hearths included.
- `POST /api/partners/songchainn/sparks`: light a Spark (moment, event or token) on the
  SONGCHAINN Hearth and on the Hearths it opened or an admin linked.
- `POST /api/partners/songchainn/token`: attach a Clanker V5 token on Base to a Hearth it
  opened or an admin linked, only while the Hearth has no token, and only if Base shows
  the token's current creator is that Hearth's owner wallet.

Sparkz sends it to SONGCHAINN, on one route:

- `POST /api/partners/songchainn/support`: a signed-in person backs a SONGCHAINN song or
  artist. The browser calls this route with its session, not with the token; Sparkz then
  sends the token to SONGCHAINN's `sparkz-support` function.

## What it cannot do

- It is not admin and never passes `isAdmin()`.
- It cannot approve a Hearth: Hearths the partner opens start as `review: "pending"` and
  only Zaal approves them.
- It cannot launch a token or deploy an Empire.
- Its writes reach no Hearth other than the SONGCHAINN Hearth and those marked
  `metadata.partner: "songchainn"`.
- It does not replace an owner wallet that is already set. It can add one to a Hearth that
  has a Farcaster owner but no wallet (see below). The check and the write are two
  steps, so two calls racing on a Hearth with no owner can each set one; the last write
  wins. Making the update conditional on the wallet still being empty would close that.
- Links it writes must be `https://songchainn.com` pages. The old `songchainn.xyz` is
  still accepted and saved as `songchainn.com`. A Hearth picture may be any https address.

## What a leaked token would allow

Anyone holding it could:

- open pending Hearths in SONGCHAINN's name;
- set their own wallet as owner of any Hearth the partner opened or an admin linked that
  has none yet, approved ones included. Signing in with that wallet then gives them
  everything a Hearth owner can do on it. This includes a Hearth that already has a
  Farcaster owner and no wallet, such as a linked one: it then has two owners, because the
  Farcaster owner and the wallet can each manage it;
- fill an empty bio, picture or parent Hearth on a Hearth the partner opened or an admin
  linked;
- attach a Clanker V5 token they created to a Hearth the partner opened or an admin linked,
  if it has no token and its owner wallet is theirs, including one they have just claimed
  as above;
- light Sparks on SONGCHAINN Hearths. Partner Sparks are created live, so on an approved
  Hearth they are public at once. On a pending or rejected Hearth, `GET /api/sparks?slug=`
  answers as if the Hearth were missing, except to its owner or an admin;
- send backings to SONGCHAINN's `sparkz-support` function as if they came from Sparkz.
  What that function checks besides the token is in SONGCHAINN's code, not this repo.

Closed gap (ORD-1374 item 1, sparkz PR 516, merged 3 Dec 2026): an Empire deploy is refused
for any Hearth whose review is not approved, partner Hearths included, so the owner wallet on
a pending partner Hearth cannot deploy a live Empire before Zaal approves it.

## Rules for the value

- At least 32 characters. With a shorter value, or none, the three inbound routes answer
  401 and the support route answers 500 to a signed-in person.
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
4. Check: one partner call from SONGCHAINN succeeds, a call with the old value gets 401,
   and backing a SONGCHAINN song from Sparkz succeeds.
5. Note the date of the rotation in the Agent orders row that tracks it.

To revoke without a replacement, delete the variable and redeploy: the hearths, sparks
and token routes then answer 401. The support route answers 401 to a signed-out visitor
and 500 to a signed-in one, and sends nothing to SONGCHAINN. This only stops Sparkz from
accepting and sending the value. SONGCHAINN must also remove it on their side, or a holder
can still send it to their function.

## Later

If the swap window becomes a problem, the code can accept a second variable during a
rotation (old and new both valid for a day), the way the agent token moved from
`SPARKZ_ADMIN_TOKEN` to `SPARKZ_AGENT_TOKEN`. Not built yet.
