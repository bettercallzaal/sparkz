---
topic: technology
type: decision
status: plan-for-zaal
last-validated: 2026-12-04
related-docs: "2756, 2759, 2763"
original-query: "Songchain torch. Is its own sparkz app. ... We should make a user journey for different users. ... I'm most excited about torch idea. Make that asap" (Zaal, TG 29098 to 29119, 4 Dec 2026)
tier: STANDARD
---

# 2764: Torches, apps that run on Sparkz

> **Goal:** A word and a shape for apps built on Sparkz (SONGCHAINN first), separate from Hearths, plus a user journey for each kind of user. Build plan at the end. Three questions for Zaal before code.

## The words

| Word | What it is | Example |
|------|-----------|---------|
| **Hearth** | A project's home page on Sparkz: who built it, what happened, who backs it. | ZAO Festivals, a single artist |
| **Spark** | One dated thing on a Hearth: a release, an event, a merged PR. | "SAMMIE joined SONGCHAINN" |
| **Torch** | An app that runs on Sparkz and carries the fire out to its own site. It opens Hearths and lights Sparks for its own users through a scoped key. | SONGCHAINN (songchainn.xyz) |

A Torch is not a bigger Hearth. A Hearth is a page; a Torch is a product with its own users, its own site and a key into Sparkz.

## What already exists (so v1 is small)

SONGCHAINN already works as a Torch without the word:
- A **scoped partner token** that can only open Hearths for its own artists (pending, an admin approves) and light Sparks on them. It cannot approve, launch tokens or touch other Hearths (`src/lib/partner-songchainn.ts`).
- Artist Hearths carry `metadata.partner = "songchainn"`.
- The sync runs every 10 minutes, 5 artists a run.

So v1 turns this one-off partner into a general Torch, with no database migration.

## User journeys

**1. The Torch builder (the SONGCHAINN team)**
Applies on Sparkz with the app name, site and what it wants to do ("open Hearths for my artists"). A ZAO admin approves, and the builder gets a Torch page and one scoped key. They wire the key into their server, and their users' Hearths start appearing as pending. Their Torch page shows every Hearth and Spark it lit.

**2. The creator inside a Torch (an artist on SONGCHAINN)**
Signs up on songchainn.xyz as usual. A Sparkz Hearth opens for them by itself ("pending" until approved). Each release on SONGCHAINN lights a Spark on their Hearth. They can claim the Hearth with their wallet or Farcaster and edit it, and they never need to visit Sparkz to keep it alive.

**3. The fan or backer**
Finds an artist on SONGCHAINN, taps "Back on Sparkz", lands on the artist's Hearth, plays the music there (the players are live), and backs them in one tap. They can also open the SONGCHAINN Torch page and browse every artist it carries.

**4. The ZAO admin (Zaal, IMan)**
Sees a Torches list: who has a key, how many Hearths each opened, what is pending. Approves new Torches and pending Hearths, and can pause or rotate a Torch's key in one place, with no Vercel env change per partner.

**5. An agent**
Reads the Torch through the existing ZAO MCP: which Hearths it opened, and their Sparks. Read-only, like the rest of the MCP.

## Build plan

1. **Torch page.** `/t/<slug>` shows the app (name, site, logo), counts and the Hearths it opened. In v1 a Torch is a Hearth with `metadata.kind = "torch"`, so no migration. SONGCHAINN's own Hearth becomes the first Torch.
2. **General Torch keys.** Replace the SONGCHAINN-only env token with per-Torch keys (hashed, stored on the Torch, rotatable from admin). The scope rules stay exactly as today. This step needs one table, so it is a migration and needs Zaal's merge.
3. **Admin Torches list.** Approve, pause, rotate.
4. **"Lit by SONGCHAINN" badge** on every Hearth a Torch opened, linking to the Torch.
5. **Apply page** for new Torch builders.

Steps 1 and 4 can ship this week with no migration. Step 2 also replaces the token Zaal pasted in the DM, so rotation happens in the admin page from then on.

## Questions for Zaal

1. Does the SONGCHAINN Hearth simply become the SONGCHAINN Torch, at /t/songchainn?
2. Who can apply for a Torch: ZAO members only (same rule as Hearths), or any builder?
3. Does a Torch ever get a token or Empire of its own, or is that only ever per Hearth?

## Community roles (Zaal, TG 29131 to 29137)

Every role above guest is a Hat (Hats Protocol, tree 226), so it is always an NFT in the person's own wallet. Users claim and sign with their own wallet; Sparkz never holds a key that mints for them.

| Role | How you get it | What it unlocks |
|------|----------------|-----------------|
| **Guest** | Sign in with a web2 login (Google, Apple, GitHub, email) | Look around, boost, follow |
| **Member** | Claim the free basic ZAO Member hat into your wallet | Start a Hearth, join a project, show up in the member list |
| **Project lead** | Wears the project's hat (SONGCHAIN 226.1.1.17, ZAO FESTIVALS 226.1.1.6, COC ConcertZ 226.1.1.13) | Edit the Hearth or Torch, request teammates |
| **Teammate** | A child hat under the project hat, after the lead's request is approved | Light Sparks on that project |
| **Admin** | Governance Council (226.1.1) or the current Sparkz admin list | Approve Hearths, Torches, keys |

Per-project hats sit under each project's own hat, never under Sparkz (Zaal, 4 Nov). Sparkz holds only the Member and verifier hats.

**Order to build:** guest label for web2 logins (no chain), then reading hats from the wallet to show Member and lead, then the lead's "request a teammate" flow. Waiting on: the Member hat id.
