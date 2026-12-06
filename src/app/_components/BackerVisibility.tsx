"use client";

import { useEffect, useState } from "react";

const endpoint = "/api/me/backer-visibility";

export default function BackerVisibility() {
  const [setting, setSetting] = useState<boolean | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        setSetting(data.show_as_backer);
      } catch {
        if (!controller.signal.aborted) setMessage("Could not load backer visibility.");
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  async function save(show: boolean) {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ show_as_backer: show }),
      });
      if (!response.ok) throw new Error();
      setSetting(show);
      setMessage("Backer visibility saved.");
    } catch {
      setMessage("Could not save backer visibility. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-1 px-3 py-2 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={setting !== undefined && setting !== false}
          disabled={setting === undefined || saving}
          onChange={(event) => void save(event.target.checked)}
          aria-describedby="backer-visibility-note"
        />
        Show my name as a backer
      </label>
      <p id="backer-visibility-note" className="text-muted">
        Your Farcaster name shows on the Hearths you back. Turn this off to show as &apos;a supporter&apos;.
      </p>
      {setting === null && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(true)}
          className="underline disabled:opacity-50"
        >
          Show my name on earlier boosts too
        </button>
      )}
      <p role="status" className="text-muted">{message}</p>
    </div>
  );
}
