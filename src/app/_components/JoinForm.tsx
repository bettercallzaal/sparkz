"use client";

import { useState } from "react";
import { useToast } from "./toast";
import { trackEvent } from "@/lib/analytics-client";

export default function JoinForm({ interest }: { interest?: string }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  const join = async () => {
    if (!email.trim()) return;
    setState("busy");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), interest }),
      });
      const json = await res.json();
      setState(json.ok ? "done" : "error");
      if (json.ok) trackEvent("sign_up", { kind: "waitlist" });
      toast(
        json.ok ? "You're on the list - welcome to Sparkz." : json.error ?? "Try again.",
        json.ok ? "success" : "error",
      );
    } catch {
      setState("error");
      toast("Something went wrong - try again.", "error");
    }
  };

  if (state === "done") {
    return (
      <div className="rounded-lg border border-accent/40 bg-accent/10 p-4 text-sm">
        You are on the list. We will reach out as Sparkz opens up.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <input
        type="email"
        inputMode="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && email.trim() && join()}
        placeholder="you@email.com"
        className="min-h-11 flex-1 rounded-md border border-border bg-card px-3 py-2.5 text-sm outline-none focus:border-accent"
      />
      <button
        onClick={join}
        disabled={state === "busy" || !email.trim()}
        className="btn-spark min-h-11 rounded-md px-5 py-2.5 text-sm disabled:opacity-40"
      >
        {state === "busy" ? "Joining..." : "Join Sparkz"}
      </button>
      {state === "error" && (
        <span className="self-center text-xs text-red-400">
          Something went wrong - try again.
        </span>
      )}
    </div>
  );
}
