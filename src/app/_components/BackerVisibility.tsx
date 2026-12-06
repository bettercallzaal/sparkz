"use client";

import { useEffect, useState } from "react";

// "Show me as a backer" on Me (ORD-1710). On means your public name and photo show on the
// Backers list of Hearths you boosted; off means "a supporter". Wallet and email never show.
export default function BackerVisibility() {
  const [value, setValue] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/me/backer-visibility", { credentials: "include" })
      .then((r) => r.json())
      .then((j) => (j?.ok ? setValue(Boolean(j.data.show_as_backer)) : setValue(null)))
      .catch(() => setValue(null));
  }, []);

  if (value === null) return null;

  const toggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/me/backer-visibility", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ show_as_backer: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (json?.ok) setValue(next);
      else setError("Could not save. Try again.");
    } catch {
      setError("Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <label className="flex items-start gap-3 py-2 text-sm">
      <input
        type="checkbox"
        checked={value}
        disabled={busy}
        onChange={(e) => void toggle(e.target.checked)}
        className="mt-1"
      />
      <span>
        Show me as a backer
        <span className="block text-xs text-muted">
          Your public name and photo show on the Backers list of Hearths you boosted. Turn it
          off and you show as &quot;a supporter&quot;. Your wallet and email never show.
        </span>
        {error && <span className="block text-xs text-red-400">{error}</span>}
      </span>
    </label>
  );
}
