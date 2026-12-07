# Wireframes

Phone-size wireframes (390 x 844) for the two "me" tabs, in the Sparkz dark theme. Penpot is parked, so these are Excalidraw files kept in the repo (ORD-1047). Gold notes beside each frame say what is built and what is proposed. Names, counts and dates are placeholders, not data.

The committed SVG previews render inline below on GitHub. After editing any `.excalidraw` file, run `node scripts/export-wireframes.mjs` from the repository root and commit the updated SVG exports alongside it. The exporter uses only Node built-ins for SVG. It writes a PNG next to each SVG only when `sips` is available and the conversion succeeds. Every wireframe below is committed as three files: the `.excalidraw` source named in its heading, the `.svg` shown inline, and a `.png` export of that SVG beside it. You can also open a source file at [excalidraw.com](https://excalidraw.com) (File, Open) or with the VS Code Excalidraw extension.

FigCraft trial previews from PR #473 are in [`docs/design/figcraft-trial/`](../figcraft-trial/).

## my-hearths.excalidraw

![My Hearths screens: main list and Yours empty state](my-hearths.svg)

Two frames. The main frame reflects PR #468 (branch `ws/my-hearths-rebuild`, `src/app/my-hearths/MyHearthsList.tsx` and `src/lib/my-hearths-view.ts`): search box, role chips with counts (All, Yours, You back, On the team), sort by Last activity or Name, and rows with logo, name, one-line description, boosts and backers, last activity and a status pill (lit, tokenized, pending). Above them sits a proposed "Top 5 Hearths" section: five ranked slots that show on the profile and say what you are working on now. Picking the five is not built yet (ORD-1038). The second frame is the empty state for the Yours chip, with the copy from `emptyStateFor()`.

## my-sparkz.excalidraw

![My Sparkz screen: grouped Sparks list](my-sparkz.svg)

One frame based on main after #466 (`src/app/my-sparkz/MySparkzList.tsx` and `src/lib/my-sparkz-view.ts`): kind chips with counts (All, Bounties, Boosts, Events, Collectibles, Collectibles, Moments) and sort by Newest or By Hearth. The token and NFT filters each have their own Collectibles chip. Rows show a kind tag, a date, the detail line from `rowDetail()` (for example "Open, 3 claims" or "Boosted once") and one next action from `nextAction()` (View, Share or See claims). The frame groups Sparks under a header for the Hearth each one lives in, which is the target in ORD-1047; on main today each row carries its own Hearth logo and name instead. No amounts are shown.

## profile-privacy.excalidraw

![Profile privacy: own profile and the Privacy settings](profile-privacy.svg)

Two frames, proposed, revised after Zaal's answers on 2 Dec. Your own Me tab shows a nickname, never a wallet. New profiles start Private, and one line under the name says who can see the profile. The pinned row holds up to 5 Friends, and counts for Following, Followers and Friends sit under it. Settings folds today's Custody wallet and Linked wallet rows (`src/app/profile/page.tsx` lines 278-285) into one Wallets row that is hidden by default. The Privacy screen has three levels: Public, Friends (mutual follows) and Private (selected, the starting level). It also has a "Show my wallets" switch that is off by default, because following someone must never expose their wallet unless its owner set it Public, and a box saying what always stays public.

## friends.excalidraw

![People: Friends list, the two not-followed-back lists, and Follow buttons in place](friends.svg)

Three frames, proposed, revised after Zaal's answers on 2 Dec. There are no friend requests. Follow is one-way, and two people who follow each other are Friends. The first frame is the People screen, with chips for Friends, Following and Followers and a Pin control. The second shows the two lists: people you follow who have not followed back, and people who follow you whom you have not followed back (with Follow back). The third shows a Follow button wherever a person already appears in the alpha: a Hearth's team, the activity strip and project cards. The button reads Follow, Following, Follow back or Friends. A public profile page is the next build after the alpha, so tapping a name opens nothing yet.

## native-sign-in.excalidraw

![Native sign-in: signed-out screen, email code, first-run nickname and privacy](native-sign-in.svg)

Three frames. The signed-out iPhone screen with Sign in with Apple in Apple's own style, then Farcaster, GitHub and email, and wallet behind More ways. Today the iPhone app shows only the email code (`OtherSignIn.tsx` line 21); native Apple sign-in is on branch `ws/ord1113-native-signin`, and is planned to ship after build 7 (not merged yet). The email frame keeps the built copy and proposes six code boxes with autofill. The last frame is a proposed first-run screen to pick a nickname and a privacy level, with Private preselected.

These three were generated as Excalidraw JSON and exported with `scripts/export-wireframes.mjs`. In the PNGs, sips drops the line offsets inside a multi-line text element, so each line is its own element here. The black box in the top-left corner of every PNG, including the older two, comes from the same renderer.

## hat-claim.excalidraw

![Sparkz Alpha hat: design draft, claim states, claim with and without a wallet](hat-claim.svg)

Three frames, a plan for ORD-1189 (not built). The first is the Sparkz Alpha hat: a layout draft of the badge (a gold spark on a dark round badge; the real art is still to be made), its on-chain description, and how it shows on your Me tab with no wallet address. The second shows the claim card on the Sparkz Hearth in each state, from "Hats open soon" (the 4pm fallback, which FirstHat.tsx already has) to Worn. The third is the claim itself: from your own wallet on Base; sent with no fee in Zaal's batch if the hat is ClaimableFor; and the no-wallet path, which saves your spot and links a wallet through the existing sign-in link flow. Sparkz never makes or holds a wallet. No GitHub star or follow is part of the hat. The full plan is in the lane's handoff, `sparkz-hat-plan-dec2.md`.

A first art draft for the hat, made from the Sparkz brand logo, is at [`../hats/sparkz-alpha-hat.png`](../hats/sparkz-alpha-hat.png). It is a draft only: it is not uploaded anywhere and not on-chain.
