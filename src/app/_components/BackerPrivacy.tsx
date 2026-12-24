"use client";

import { useEffect, useState } from "react";

// ORD-1710: names show on the Hearths you back by default. Turning this on shows you as
// "user #N" instead, a number that is the same everywhere and never your wallet or FID.
const endpoint = "/api/me/backer-privacy";

export default function BackerPrivacy() {
  const [isPrivate, setIsPrivate] = useState<boolean | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(endpoint, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        setIsPrivate(Boolean(data?.private));
      } catch {
        if (!controller.signal.aborted) setMessage("Could not load this setting.");
      }
    })();
    return () => controller.abort();
  }, []);

  async function save(next: boolean) {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ private: next }),
      });
      if (!response.ok) throw new Error();
      setIsPrivate(next);
      setMessage("Saved.");
    } catch {
      setMessage("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-1 px-3 py-2 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={isPrivate === true}
          disabled={isPrivate === undefined || saving}
          onChange={(event) => void save(event.target.checked)}
          aria-describedby="backer-privacy-note"
        />
        Private backer
      </label>
      <p id="backer-privacy-note" className="text-muted">
        Your Farcaster name shows on the Hearths you back. Turn this on to show as a user number instead. It is
        the same number on every Hearth. The owner of a Hearth you back still sees your name.
      </p>
      <p role="status" className="text-muted">{message}</p>
    </div>
  );
}
