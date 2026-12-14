"use client";

import { useEffect, useState } from "react";

type Change = { old_value: string | null; new_value: string | null; changed_by: string; changed_at: string };
export default function AdminSettingsPanel() {
  const [value, setValue] = useState("");
  const [changes, setChanges] = useState<Change[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" }).then(async (r) => {
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error ?? "Could not load settings");
      setValue(j.data.testflightUrl ?? ""); setChanges(j.data.changes ?? []);
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load settings")).finally(() => setBusy(false));
  }, []);
  async function save() {
    setBusy(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/admin/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ testflightUrl: value || null }) });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error ?? "Could not save setting");
      setValue(j.data.testflightUrl ?? ""); setMessage("Saved. The public home page now uses this value.");
      const fresh = await fetch("/api/admin/settings", { cache: "no-store" }).then((x) => x.json());
      if (fresh.ok) setChanges(fresh.data.changes ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save setting"); }
    finally { setBusy(false); }
  }
  return <div className="space-y-6">
    <section className="glass space-y-3 p-5">
      <h2 className="text-lg font-semibold">iOS TestFlight link</h2>
      <p className="text-sm text-muted">This public link appears on the Sparkz home page. Leave it blank to hide it. Only Zaal can change it.</p>
      <label className="block text-sm" htmlFor="testflight-url">Public TestFlight URL</label>
      <input id="testflight-url" type="url" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://testflight.apple.com/join/…" className="min-h-11 w-full rounded-lg border border-border bg-background px-3" />
      <button type="button" disabled={busy} onClick={save} className="btn-spark rounded-lg px-4 py-2 text-sm disabled:opacity-50">Save setting</button>
      {busy && <p role="status" className="text-xs text-muted">Loading…</p>}{message && <p role="status" className="text-sm text-green-500">{message}</p>}{error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </section>
    <section className="glass p-5"><h2 className="mb-3 text-lg font-semibold">Recent changes</h2>{changes.length ? <ol className="space-y-2 text-xs text-muted">{changes.map((c) => <li key={`${c.changed_at}-${c.changed_by}`}>{new Date(c.changed_at).toLocaleString()} · {c.changed_by} · {c.old_value || "off"} → {c.new_value || "off"}</li>)}</ol> : <p className="text-sm text-muted">No changes recorded yet.</p>}</section>
  </div>;
}
