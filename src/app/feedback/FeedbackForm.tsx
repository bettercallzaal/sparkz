"use client";

import { useState } from "react";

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
      <section role="status" className="mine-empty">
        <p>Thank you, we got it.</p>
        <button
          type="button"
          onClick={() => {
            setText("");
            setSent(false);
          }}
          className="pg-btn mt-5"
        >
          Send something else
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="pg-form">
      <div>
      <label htmlFor="feedback-text">What happened, or what would you change?</label>
      <textarea
        id="feedback-text"
        required
        minLength={5}
        maxLength={3000}
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="mt-2"
      />
      </div>
      <div>
      <label htmlFor="feedback-name">Your name or handle (optional)</label>
      <input
        id="feedback-name"
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="mt-2"
      />
      </div>
      <p className="text-base text-muted">
        Feedback is public. Leave out emails, phone numbers and anything private.
      </p>
      <button
        type="submit"
        disabled={busy}
        className="btn-spark disabled:opacity-60"
      >
        {busy ? "Sending..." : "Send feedback"}
      </button>
      {error && (
        <p role="alert" className="pg-bad">
          {error}
        </p>
      )}
    </form>
  );
}
