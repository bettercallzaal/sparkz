"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { PublicProposal } from "@/lib/hearth-vote-store";
import { refreshMe } from "@/lib/view-as";
import { proposalLabel, resultWords, timeLeft, voteRecordedWords } from "@/lib/hearth-proposals";

// The Hearth's approval vote (ORD-1743): status, tally, time left, and the actions the
// viewer can take. Plain words, counts only, no percentages. The server decides who may
// act; the buttons here only show what to try.
// Loaded only for someone who has to sign in with a wallet to vote.
const WalletSignIn = dynamic(() => import("./WalletSignIn"), { ssr: false });

export default function HearthVotePanel({
  hearthId,
  proposal,
  signedIn,
  hasWallet,
  admin,
  canVeto,
  now,
}: {
  hearthId: string;
  proposal: PublicProposal | null;
  signedIn: boolean;
  /** The sign-in carries a wallet. Votes are counted by what a wallet holds, so a Farcaster
   *  sign-in alone is refused by the server; say so instead of offering Yes and No. */
  hasWallet: boolean;
  admin: boolean;
  /** Zaal only: the pilot veto is not for every admin. */
  canVeto: boolean;
  now: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  // The voter's own ballot code, kept on screen for this visit only. It is not stored on
  // the device: on a shared browser a saved code would show the next person how you voted.
  const [myCode, setMyCode] = useState<string | null>(null);

  async function call(path: string, body: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (json.ok) {
        if (json.data?.recorded) {
          const told = voteRecordedWords(json.data.choice, json.data.receipt);
          setMyCode(told.code);
          setMsg(told.text);
        }
        router.refresh();
      }
      else setMsg(json.error ?? "That did not work. Try again.");
    } catch {
      setMsg("That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const live = proposal && (proposal.status === "proposed" || proposal.status === "voting");
  return (
    <section id="vote" className="glass mb-8 scroll-mt-20 p-4">
      <h2 className="mb-1 text-sm font-medium">Approval vote</h2>
      {msg && <p className="my-2 rounded-lg border border-accent/40 p-3 text-sm" role="alert">{msg}</p>}
      {!proposal && (
        <>
          <p className="mb-3 text-xs text-muted">This Hearth has not been proposed for a vote yet.</p>
          {signedIn && (
            <button className="btn-spark rounded-lg px-4 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => call("/api/hearth-proposals", { action: "propose", hearth_id: hearthId })}>
              Propose this Hearth
            </button>
          )}
          {!signedIn && <p className="text-xs text-muted">Sign in on the Me page to propose it.</p>}
        </>
      )}
      {proposal && (
        <>
          <p className="mb-1 text-sm">
            <strong>{proposalLabel(proposal.status)}</strong>
            {proposal.status === "voting" && <span className="text-muted">, {timeLeft(proposal.closes_at, new Date(now))}</span>}
          </p>
          {proposal.status === "vetoed" && proposal.veto_reason && (
            <p className="mb-2 text-xs">Zaal used the pilot veto. Reason: {proposal.veto_reason}</p>
          )}
          {proposal.status !== "proposed" && proposal.status !== "vetoed" && (
            <p className="mb-2 text-xs text-muted">
              {resultWords(proposal.result ?? proposal.tally)}
            </p>
          )}
          {proposal.status === "voting" && (
            <progress className="vote-bar" value={proposal.tally.ogTurnout} max={proposal.tally.floor} aria-label="OG that took part, out of what is needed" />
          )}
          {proposal.status === "proposed" && <p className="mb-2 text-xs text-muted">Waiting for voting to open after the Monday fractal. Voting then runs 7 days.</p>}
          {proposal.status === "voting" && signedIn && hasWallet && (
            <div className="mb-2 flex gap-2">
              <button className="btn-spark rounded-lg px-4 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => call("/api/hearth-votes", { proposal_id: proposal.id, choice: "yes" })}>Vote Yes</button>
              <button className="btn-spark rounded-lg px-4 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => call("/api/hearth-votes", { proposal_id: proposal.id, choice: "no" })}>Vote No</button>
            </div>
          )}
          {proposal.status === "voting" && signedIn && !hasWallet && (
            <div className="mb-3 rounded-lg border border-accent/40 p-4">
              <p className="mb-3 text-sm">
                Votes are counted by the Respect in your wallet, and you are not signed in with one. Sign in with
                the wallet that holds your Respect (OG or ZOR) to vote. It replaces the sign-in you are using now.
              </p>
              <WalletSignIn onSignedIn={() => { void refreshMe(); router.refresh(); }} />
            </div>
          )}
          {proposal.status === "voting" && !signedIn && <p className="mb-2 text-xs text-muted">To vote, sign in with a crypto wallet that holds Respect (OG or ZOR).</p>}
          {admin && proposal.status === "proposed" && (
            <button className="btn-spark mb-2 rounded-lg px-4 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => call("/api/hearth-proposals", { action: "open", proposal_id: proposal.id })}>Open voting for 7 days</button>
          )}
          {canVeto && (live || proposal.status === "passed") && (
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-muted">Pilot veto</summary>
              <div className="mt-2 flex flex-col gap-2">
              <label className="text-xs text-muted" htmlFor="veto-reason">Pilot veto reason (shown publicly)</label>
              <input id="veto-reason" className="min-h-11 w-full rounded-lg border border-border bg-background px-3" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
              <button className="btn-spark rounded-lg px-4 py-2 text-sm disabled:opacity-50" disabled={busy || reason.trim().length < 5} onClick={() => call("/api/hearth-proposals", { action: "veto", proposal_id: proposal.id, reason })}>Use the pilot veto</button>
              </div>
            </details>
          )}
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-muted">Check the count ({proposal.ballots.length} votes)</summary>
            <ul className="mt-2 space-y-1">
              {proposal.ballots.map((b, i) => (
                <li key={b.code ?? i} className={myCode && b.code === myCode ? "font-medium" : undefined}>
                  {b.code ? `${b.code}: ` : ""}{b.choice === "yes" ? "Yes" : "No"}
                  {myCode && b.code === myCode ? " (your vote)" : ""}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-muted">A code stands in for a person and only its owner can match it (you are shown yours when you vote). Crypto wallet addresses are never shown. The same list is at /api/hearth-votes?hearth_id={hearthId}.</p>
          </details>
        </>
      )}
      {myCode && (
        <p className="mt-2 rounded-lg border border-border px-3 py-2 text-sm">
          Your ballot code: <code className="select-all font-mono text-base">{myCode}</code>
        </p>
      )}
    </section>
  );
}
