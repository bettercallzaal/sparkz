import { loadBountiesTab, type HearthBountyView } from "@/lib/poidh/hearth-bounties";
import type { ChainBounty } from "@/lib/poidh/client";
import { CLAIMS_CAP } from "@/lib/poidh/abi";
import { readClosing, readEntry, readRules, timeLeft } from "@/lib/poidh/entry-text";
import { formatEth } from "@/lib/poidh/vote-state";
import "../bounties.css";
import BountyReel from "./BountyReel";
import BountyView, { PoidhLink } from "./BountyView";
import CreateBountyForm from "./CreateBountyForm";

const nowSeconds = () => Math.floor(Date.now() / 1000);
// "Round 3: make the recap" is shown as "Make the recap": the number means nothing to a visitor.
const plainTitle = (name: string) => {
  const t = name.replace(/^Round \d+:\s*/i, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const entryCount = (b: ChainBounty) =>
  b.claims.length === 0 ? "No entries yet" : `${b.claims.length >= CLAIMS_CAP ? `${CLAIMS_CAP}+` : b.claims.length} ${b.claims.length === 1 ? "entry" : "entries"} in`;

function stateLine(b: ChainBounty, now: number): string {
  if (b.state.status === "voting") return "Vote in progress";
  if (b.state.status === "vote_ended") return "Vote ended";
  if (b.state.status === "accepted") return "Winner picked";
  if (b.state.status === "cancelled") return "Cancelled";
  const closes = readClosing(b.description, b.createdAt);
  if (closes === null) return "Open now";
  return timeLeft(closes, now) ?? "Entry date passed. Waiting for the pick";
}

const canEnter = (i: HearthBountyView, now: number) => {
  if (i.chain?.state.status !== "open") return false;
  const closes = readClosing(i.chain.description, i.chain.createdAt);
  return closes === null || closes > now;
};

// The Bounties tab on a Hearth page: a poidh bounty is a Spark opportunity on the Hearth.
// Bounties linked to THIS Hearth are read from Base and shown in full; every other poidh
// bounty lives on poidh.xyz. The owner sees the create form (owner-only, enforced again on
// the server); everyone else reads.
export default async function HearthBountiesTab({
  hearthId,
  hearthName,
  ownerFid,
  ownerWallet = null,
}: {
  hearthId: string;
  hearthName: string;
  ownerFid: number | null;
  ownerWallet?: string | null;
}) {
  const { enabled, items } = await loadBountiesTab(hearthId);
  const now = nowSeconds();
  // The newest bounty people can still enter leads. With none open, the newest one that has
  // entries leads, so the work is still seen.
  const lead = items.find((i) => canEnter(i, now)) ?? items.find((i) => i.chain && i.chain.claims.length > 0);
  const b = lead?.chain;
  // Someone who names themselves in one entry is named on all of theirs. Nobody is shown as
  // a wallet address here; the full list below still has it.
  const names = new Map<string, string>();
  for (const i of items) for (const c of i.chain?.claims ?? []) {
    const maker = readEntry(c.name, c.description).maker;
    if (maker && !names.has(c.issuer)) names.set(c.issuer, maker);
  }
  return (
    <section>
      {lead && b && (
        <BountyReel
          title={plainTitle(b.name)}
          pot={formatEth(b.amountWei)}
          when={stateLine(b, now)}
          count={entryCount(b)}
          url={b.url}
          canEnter={canEnter(lead, now)}
          brief={b.description.split(/\n\s*(?:Clips:|RULES\b|\d{1,2}[.)]\s)/)[0].trim().slice(0, 600)}
          rules={readRules(b.description)}
          entries={b.claims.map((c) => {
            const e = readEntry(c.name, c.description);
            return { id: c.id, title: e.title, by: [names.get(c.issuer), e.ai ? "AI edit" : null].filter(Boolean).join(", "), video: e.video, idea: e.idea };
          })}
        />
      )}
      <h2 className="mb-1 text-sm font-medium">{lead ? "All bounties" : "Bounties"}</h2>
      <p className="mb-3 text-xs text-muted">
        Open a bounty for work {hearthName} needs done. The reward is held by poidh&apos;s bounty program, not by
        Sparkz. Other bounties live on <PoidhLink />.
      </p>
      {enabled && <CreateBountyForm hearthId={hearthId} ownerFid={ownerFid} ownerWallet={ownerWallet} />}
      {!enabled ? (
        <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted">
          Bounties open soon.
        </p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted">No bounties yet.</p>
      ) : (
        items.map((i) =>
          i.chain ? (
            <details key={i.row.id} className="bounty-more">
              <summary>
                <span>
                  {plainTitle(i.chain.name)}
                  <small>{stateLine(i.chain, now)}. {entryCount(i.chain)}.</small>
                </span>
                <span>{formatEth(i.chain.amountWei)} ETH</span>
              </summary>
              <ul>
                <BountyView bounty={i.chain} txHash={i.row.txHash} />
              </ul>
            </details>
          ) : (
            <ul key={i.row.id}>
              <BountyView bounty={null} txHash={i.row.txHash} />
            </ul>
          ),
        )
      )}
    </section>
  );
}
