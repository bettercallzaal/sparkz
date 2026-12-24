"use client";

import { useState } from "react";

const FIELD = "mt-1 w-full rounded-lg border border-border bg-transparent px-3 text-sm";

// No account needed. What is typed becomes a public GitHub issue, so it says that up front.
export default function FeedbackForm() {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, ...(name.trim() ? { name } : {}) }),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (j?.ok) setSent(true);
      else setError(j?.error ?? "We could not send it. Try again in a minute.");
    } catch {
      setError("We could not send it. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <section role="status" className="glass mt-6 p-5">
        <p className="font-medium">Thank you, we got it.</p>
        <button
          type="button"
          onClick={() => {
            setText("");
            setSent(false);
          }}
          className="mt-3 inline-flex min-h-11 items-center text-sm text-muted hover:text-foreground"
        >
          Send something else
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="glass mt-6 p-5">
      <label htmlFor="feedback-text" className="text-sm font-medium">
        What happened, or what would you change?
      </label>
      <textarea
        id="feedback-text"
        required
        minLength={5}
        maxLength={3000}
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={`${FIELD} py-2`}
      />
      <label htmlFor="feedback-name" className="mt-4 block text-sm font-medium">
        Your name or handle (optional)
      </label>
      <input
        id="feedback-name"
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={`${FIELD} min-h-11`}
      />
      <p className="mt-3 text-xs text-muted">
        Feedback is public. Leave out emails, phone numbers and anything private.
      </p>
      <button
        type="submit"
        disabled={busy}
        className="btn-spark mt-4 min-h-11 w-full rounded-lg px-5 text-sm font-semibold disabled:opacity-60"
      >
        {busy ? "Sending..." : "Send feedback"}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}
