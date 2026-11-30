# Merged PR contribution records

## 1. Goal

**Zaal:** Every merged PR across the ZAO repos, including Sparkz, ZAOOS, ZAOfractal and ZAOMixZ, becomes a contribution record. This makes contribution visible and lets the record feed the Monday fractal.

Respect stays peer-ranked. Sparkz never holds or promises Respect. The operator holds it. The agent is only logged.

## 2. Decision

**Zaal, 30 Nov 2026, 08:13:** Use one GitHub App installed on all ZAO repos, rather than one webhook per repo. A plain webhook on Sparkz alone is the fallback.

**Webhook route sketch, unverified, from Neon:** Read the raw request body, check the HMAC with `timingSafeEqual`, keep only merged PRs, then insert with `ON CONFLICT (repo, pr_number) DO NOTHING`. Store the delivery ID and do a one-time backfill.

Planned route path: `src/app/api/webhooks/github/route.ts`.

## 3. Credit rule

**Zaal, 30 Nov 2026, 08:23:** Credit the human operator named in the PR template. If that field is blank, use the PR's GitHub author. Log agents on the record, but never make an agent the holder.

## 4. Template fields

Required fields:

- Operator
- Contribution type: human, ai or mixed
- Agent, or none
- Issue closed

Optional fields:

- Models
- Skills and process
- Shareable outputs, such as docs, skills or prompts others can reuse
- Bounty link
- Payout wallet

The payout wallet is hidden by default and never shown publicly. Prefer the wallet linked to the GitHub account on trysparkz.com over a wallet in the public PR body.

If any fields are missing, still record the PR and flag it as `provenance missing`.

## 5. PR template change

**Proposed, not applied:** add this block to `.github/PULL_REQUEST_TEMPLATE.md`:

```sparkz_record
Operator:
Contribution type: human | ai | mixed
Agent: none
Issue closed:
Models:
Skills and process:
Shareable outputs:
Bounty link:
Payout wallet:
```

Squash merges can drop custom trailers, so the record lives in the PR body (**unverified, from Neon**).

Commit trailer choice, `Assisted-by` or the current `Co-Authored-By`, is an open pick for Zaal.

## 6. Migration sketch

**HOLD.** The proposed `contribution_records` table has these fields:

`repo`, `pr_number`, `pr_url`, `author`, `operator`, `contribution_type`, `agent`, `models`, `process_and_skills`, `shareable_outputs`, `issue_closed`, `bounty_url`, `provenance_missing`, `delivery_id`, `merged_at`.

The migration must be additive and idempotent, enable RLS, and use a unique constraint on `(repo, pr_number)`. Per `CLAUDE.md`, a migration PR needs a HOLD line, the `hold` label, a cited scratch-database run, and Zaal's plan first.

**This PR contains no migration.**

## 7. Open questions for Zaal

- Say yes or no to new dependencies: an Octokit package for the App or backfill, and a YAML parser if the block uses YAML.
- Must a PR link an approved issue to count?
- Which commit trailer should be used?
- The Neon example used a mailbox that does not exist. What should replace it? (**unverified, from Neon**)
- Should Sparkz become its own Hearth that shows the list? This is planned under ORD-1111 Job A.

## 8. Next steps

1. Zaal says yes to the GitHub App and any dependencies.
2. Open a PR for the template change.
3. Open a migration PR on HOLD.
4. Open a PR for the webhook route.
5. Backfill existing merged PRs.
