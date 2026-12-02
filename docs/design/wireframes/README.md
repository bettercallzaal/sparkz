# Wireframes

Phone-size wireframes (390 x 844) for the two "me" tabs, in the Sparkz dark theme. Penpot is parked, so these are Excalidraw files kept in the repo (ORD-1047). Gold notes beside each frame say what is built and what is proposed. Names, counts and dates are placeholders, not data.

The committed SVG previews render inline below on GitHub. After editing any `.excalidraw` file, run `node scripts/export-wireframes.mjs` from the repository root and commit the updated SVG exports alongside it. The exporter uses only Node built-ins for SVG. It writes a PNG next to each SVG only when `sips` is available and the conversion succeeds. You can also open a source file at [excalidraw.com](https://excalidraw.com) (File, Open) or with the VS Code Excalidraw extension.

FigCraft trial previews will join here after PR #473 merges; `docs/design/figcraft-trial/` is not present on this branch.

## my-hearths.excalidraw

![My Hearths screens: main list and Yours empty state](my-hearths.svg)

Two frames. The main frame reflects PR #468 (branch `ws/my-hearths-rebuild`, `src/app/my-hearths/MyHearthsList.tsx` and `src/lib/my-hearths-view.ts`): search box, role chips with counts (All, Yours, You back, On the team), sort by Last activity or Name, and rows with logo, name, one-line description, boosts and backers, last activity and a status pill (lit, tokenized, pending). Above them sits a proposed "Top 5 Hearths" section: five ranked slots that show on the profile and say what you are working on now. Picking the five is not built yet (ORD-1038). The second frame is the empty state for the Yours chip, with the copy from `emptyStateFor()`.

## my-sparkz.excalidraw

![My Sparkz screen: grouped Sparks list](my-sparkz.svg)

One frame based on main after #466 (`src/app/my-sparkz/MySparkzList.tsx` and `src/lib/my-sparkz-view.ts`): kind chips with counts (All, Bounties, Boosts, Events, Collectibles, Collectibles, Moments) and sort by Newest or By Hearth. The token and NFT filters each have their own Collectibles chip. Rows show a kind tag, a date, the detail line from `rowDetail()` (for example "Open, 3 claims" or "Boosted once") and one next action from `nextAction()` (View, Share or See claims). The frame groups Sparks under a header for the Hearth each one lives in, which is the target in ORD-1047; on main today each row carries its own Hearth logo and name instead. No amounts are shown.

## profile-privacy.excalidraw

![Profile privacy: own profile, Privacy settings, and what a viewer sees](profile-privacy.svg)

Three frames, all proposed (Dec 2). Your own Me tab shows a nickname, never a wallet, with one line saying who can see the profile; Settings folds today's Custody wallet and Linked wallet rows (`src/app/profile/page.tsx` lines 278-285) into one Wallets row that is hidden from others by default. The Privacy screen has three levels, Public, Friends and Private, plus a "Show my wallets" switch that is off by default, and a box saying what always stays public (the nickname and credit on a Hearth's record). The third frame shows someone else's profile at each level. No page for other people's profiles exists today: `/profile` is only your own Me tab.

## friends.excalidraw

![Friends: full list with pin, and the add-friend request flow](friends.svg)

Two frames, proposed. The full list opened from the pinned row on a profile, with chips for Friends (people you added), Connected (people you share a Hearth, a backing or a PR with, taken from the record) and Requests, and a Pin control (up to 5 pinned). The second frame is the add-friend flow, drawn as a request the other person accepts, because Friends decides who can see a Friends-only profile.

## native-sign-in.excalidraw

![Native sign-in: signed-out screen, email code, first-run nickname and privacy](native-sign-in.svg)

Three frames. The signed-out iPhone screen with Sign in with Apple in Apple's own style, then Farcaster, GitHub and email, and wallet behind More ways. Today the iPhone app shows only the email code (`OtherSignIn.tsx` line 21); native Apple sign-in is on branch `ws/ord1113-native-signin`, which has no PR and waits on a yes for new dependencies. The email frame keeps the built copy and proposes six code boxes with autofill. The last frame is a proposed first-run screen to pick a nickname and a privacy level.

These three were generated as Excalidraw JSON and exported with `scripts/export-wireframes.mjs`. In the PNGs, sips drops the line offsets inside a multi-line text element, so each line is its own element here. The black box in the top-left corner of every PNG, including the older two, comes from the same renderer.
