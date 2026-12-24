"use client";

import { useEffect, useState } from "react";

// ORD-1176 profile privacy, on Me under "Privacy and data". The nickname is what other
// people see in place of a wallet; the profile and each wallet are Public, Friends only
// (people you follow who follow you back) or Private. The profile starts Public and every
// wallet Private. "Private backer", below this on the page, wins on backer lists.
// Reads and saves /api/profile/privacy; the server decides which wallets are yours.
type Level = "public" | "friends" | "private";
type Settings = {
  nickname: string | null;
  visibility: Level;
  wallets: { address: string; visibility: Level }[] | null;
};

const LEVELS: { value: Level; label: string }[] = [
  { value: "public", label: "Public" },
  { value: "friends", label: "Friends only" },
  { value: "private", label: "Private" },
];

const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;

export default function ProfilePrivacy({ farcasterName, privateBacker }: { farcasterName?: string | null; privateBacker: boolean }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [nickname, setNickname] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/profile/privacy", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!json?.ok) {
          setStatus("Privacy settings could not be loaded.");
          return;
        }
        setSettings(json.data as Settings);
        setNickname((json.data as Settings).nickname ?? "");
      })
      .catch(() => setStatus("Privacy settings could not be loaded."));
  }, []);

  async function save(body: Record<string, unknown>) {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/profile/privacy", {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!json?.ok) {
        setStatus(typeof json?.error === "string" ? json.error : "Could not save. Try again.");
        return;
      }
      setSettings(json.data as Settings);
      setNickname((json.data as Settings).nickname ?? "");
      setStatus("Saved.");
    } catch {
      setStatus("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    return status ? <p className="px-3 py-2 text-xs text-muted">{status}</p> : null;
  }

  const trimmed = nickname.trim();
  return (
    <div className="space-y-4 px-3 py-2 text-sm">
      <div>
        <label htmlFor="privacy-nickname" className="font-medium">Nickname</label>
        <p className="text-xs text-muted">What other people see as your name.{privateBacker ? " With Private backer on, backer lists show a number instead." : ""}</p>
        <div className="mt-2 flex gap-2">
          <input
            id="privacy-nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={32}
            placeholder={farcasterName ?? "Pick a nickname"}
            className="min-h-11 flex-1 rounded-md border border-border bg-card px-3"
          />
          <button
            type="button"
            disabled={saving || trimmed === (settings.nickname ?? "")}
            onClick={() => save({ nickname: trimmed === "" ? null : trimmed })}
            className="min-h-11 rounded-md bg-accent px-4 font-medium text-background disabled:opacity-50"
          >
            Save
          </button>
        </div>
        {!settings.nickname && farcasterName && trimmed === "" ? (
          <button type="button" className="mt-1 text-xs text-accent hover:underline" onClick={() => setNickname(farcasterName)}>
            Use {farcasterName}
          </button>
        ) : null}
      </div>

      <LevelPicker
        label="Who sees your profile"
        hint={`Covers your nickname and wallets.${privateBacker ? " Private does not hide your Farcaster name on the Hearths you back; Private backer does." : ""}`}
        value={settings.visibility}
        disabled={saving}
        onChange={(visibility) => save({ visibility })}
      />

      <div>
        <p className="font-medium">Wallets</p>
        <p className="text-xs text-muted">Hidden unless you open one up. Your profile setting still applies.</p>
        {settings.wallets === null ? (
          <p className="mt-2 text-xs text-muted">Your wallets could not be confirmed right now.</p>
        ) : settings.wallets.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No wallets linked.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {settings.wallets.map((w) => (
              <li key={w.address}>
                <LevelPicker
                  label={short(w.address)}
                  mono
                  value={w.visibility}
                  disabled={saving}
                  onChange={(visibility) => save({ wallets: [{ address: w.address, visibility }] })}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {status ? <p className="text-xs text-muted" role="status">{status}</p> : null}
    </div>
  );
}

function LevelPicker({
  label,
  hint,
  value,
  disabled,
  mono = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: Level;
  disabled: boolean;
  mono?: boolean;
  onChange: (v: Level) => void;
}) {
  return (
    <fieldset>
      <legend className={mono ? "font-mono text-xs" : "font-medium"}>{label}</legend>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      <div className="mt-1 grid grid-cols-3 gap-1">
        {LEVELS.map((l) => (
          <button
            key={l.value}
            type="button"
            aria-pressed={value === l.value}
            disabled={disabled}
            onClick={() => value !== l.value && onChange(l.value)}
            className={`min-h-11 rounded-md border px-2 text-xs ${
              value === l.value ? "border-accent bg-accent/15 font-medium" : "border-border text-muted"
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
