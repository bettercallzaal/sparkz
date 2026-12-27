"use client";

import { useState } from "react";
import { useToast } from "./toast";
import { useViewer } from "@/lib/view-as";
import { trackEvent } from "@/lib/analytics-client";
import JoinForm from "./JoinForm";

type Spark = { slug: string; name: string };

// "Join the team" for The ZAO's Sparks: pick a Spark, give a name and a wallet, done.
// No wallet connect, no signature: the address is typed, the route validates it and
// writes one row per wallet per Spark (see /api/team).
//
// With one Spark and source "apply" it is the "apply to the Sparkz team" form (Zaal,
// 2026-11-19: Hearth creation stays allowlist-only, "but people can apply to be part of
// the sparkz team"). The picker is hidden when there is only one Spark.
export default function JoinTeamForm({
  sparks,
  source = "zao",
}: {
  sparks: Spark[];
  source?: "zao" | "apply";
}) {
  const applying = source === "apply";
  const toast = useToast();
  const [slug, setSlug] = useState(sparks[0]?.slug ?? "");
  const [name, setName] = useState("");
  const [wallet, setWallet] = useState("");
  const [handle, setHandle] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  const viewer = useViewer();
  const walletOk = /^0x[0-9a-fA-F]{40}$/.test(wallet.trim());
  const ready = slug && name.trim() && walletOk;

  const join = async () => {
    if (!ready) return;
    setState("busy");
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          name: name.trim(),
          wallet: wallet.trim(),
          handle: handle.trim() || undefined,
          source,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setState("done");
        trackEvent("sign_up", { kind: "team" });
        toast(applying ? "Application sent." : "You're on the team list.", "success");
      } else {
        setState("error");
        toast(json.error ?? "Could not join. Try again.", "error");
      }
    } catch {
      setState("error");
      toast("Could not join. Try again.", "error");
    }
  };

  // Private alpha (lib/alpha-access.ts): /api/team refuses anyone without a listed
  // session. Say so before they fill in a wallet, and offer the waitlist instead.
  if (viewer.ready && !viewer.writesOpen) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p className="text-muted">
          Sparkz is in private testing, so team sign-ups are closed for now. Join the
          waitlist and we will tell you when they open.
        </p>
        <JoinForm interest="sparkz" />
      </div>
    );
  }

  if (state === "done") {
    const spark = sparks.find((s) => s.slug === slug)?.name ?? "the Hearth";
    if (applying) {
      return (
        <div className="rounded-lg border border-accent/40 bg-accent/10 p-4 text-sm">
          Your application to the {spark} team is in. We read every one and reach out on
          the handle or wallet you gave.
        </div>
      );
    }
    return (
      <div className="rounded-lg border border-accent/40 bg-accent/10 p-4 text-sm">
        You are on the {spark} team list. The crypto wallet address you gave is the one
        that counts for your credit on this Hearth.
      </div>
    );
  }

  const input =
    "w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {sparks.length > 1 && (
        <label className="flex flex-col gap-1 text-xs text-muted">
          Spark
          <select value={slug} onChange={(e) => setSlug(e.target.value)} className={input}>
            {sparks.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        )}
        <label className="flex flex-col gap-1 text-xs text-muted">
          Name (required)
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="your name or handle"
            className={input}
          />
        </label>{" "}
        <label className="flex flex-col gap-1 text-xs text-muted sm:col-span-2">
          Crypto wallet address (starts with 0x)
          <input
            value={wallet}
            onChange={(e) => setWallet(e.target.value)}
            placeholder="0x..."
            spellCheck={false}
            className={input}
          />
          {wallet && !walletOk && (
            <span className="text-red-400">
              That is not a crypto wallet address. It starts with 0x and is 42 characters long.
            </span>
          )}
        </label>{" "}
        <label className="flex flex-col gap-1 text-xs text-muted sm:col-span-2">
          Farcaster or X handle (optional)
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            maxLength={60}
            placeholder="@you"
            className={input}
          />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={join}
          disabled={state === "busy" || !ready}
          className="btn-spark rounded-md px-5 py-2 text-sm disabled:opacity-40"
        >
          {state === "busy"
            ? applying
              ? "Sending..."
              : "Joining..."
            : applying
              ? "Apply to the team"
              : "Join the team"}
        </button>
        {state === "error" && <span className="text-xs text-red-400">try again</span>}
      </div>
    </div>
  );
}
