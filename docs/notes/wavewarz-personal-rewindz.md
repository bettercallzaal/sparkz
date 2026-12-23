# WaveWarZ personal stats in Rewindz: what the public API allows (ORD-1457)

Checked live on 13 Dec 2026, GET only, no keys.

## Result

No code was added. The personal "your stats" card has nothing honest to key on yet.

## What the public WaveWarZ API offers per person

- `GET https://wavewarz.info/api/public/artists/{handle}` returns one artist: record (wins, losses), volume in SOL, earnings in SOL, and recent battles. `{handle}` matches a Twitter handle, Audius handle or display name.
- `GET https://wavewarz.info/api/public/battles?wallet=<solana address>` and `?artist=<handle>` filter the battle list.
- The `wallet` filter accepts a Solana address only. An Ethereum style address returns 400 "wallet must be a Solana address".
- A `fid` or `farcaster` query is ignored by the API (it says so in `ignoredParams`).
- Both are public and need no key.

## Why it cannot be wired up today

- Sparkz sign-in links a Farcaster FID and an Ethereum style wallet (`src/lib/accounts.ts`). Neither is a WaveWarZ key.
- Sparkz stores no Solana address and no artist handle for a person, so any match would be a guess. A wrong match would show another artist's numbers as yours.
- The personal Rewindz surface (PR #494) is still open and on hold, not on main, so there is no surface to extend yet.

## What would unblock it

One of these, then a small PR:

1. A person links their WaveWarZ artist handle (or Solana wallet) to their Sparkz account, with proof of ownership.
2. WaveWarZ adds a lookup by Farcaster FID.

Build rules for that PR, taken from the community card: GET only, zod check the response, cache 5 minutes, show an error state when the API is down, show an honest empty state when the person has no battles, and never display a wallet address.

## Cross-check of the community totals

wavewarz-intelligence.vercel.app serves the same deployment as wavewarz.info. Its `/api/public/stats` returned the same battle total, volume (1028.0346 SOL), artist payouts and withdrawal count as wavewarz.info. They are one source, so there is no disagreement to resolve. USD figures differ slightly only because the SOL price moved between two reads.
