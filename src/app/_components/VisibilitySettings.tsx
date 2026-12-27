"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { inMiniApp, miniAppSignIn } from "@/lib/auth-session-client";

type Integration = { id: string; label: string; sub: string; connected: boolean; value: string };

// Owner controls which integrations show on the public Hearth page. The API allows
// the Hearth's owner (verified Farcaster session) or the operator.
export default function VisibilitySettings({
  hearthId,
  slug,
  name,
}: {
  hearthId: string;
  slug: string;
  name: string;
}) {
  const [state, setState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  const [denial, setDenial] = useState<401 | 403>(401);
  const [miniApp, setMiniApp] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/capsules/visibility?hearth_id=${hearthId}`)
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) {
          if (alive) {
            setDenial(r.status);
            setState("denied");
            setMiniApp(await inMiniApp());
          }
          return;
        }
        const j = await r.json();
        if (!alive) return;
        if (j.ok) {
          setIntegrations(j.data.integrations);
          setHidden(new Set<string>(j.data.hidden));
          setState("ready");
        } else {
          setState("error");
        }
      })
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, [hearthId]);

  function toggle(id: string) {
    setSaved(false);
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setSaved(false);
    setFailed(false);
    try {
      const r = await fetch("/api/capsules/visibility", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hearth_id: hearthId, hidden_integrations: [...hidden] }),
      });
      const j = await r.json();
      if (j.ok) setSaved(true);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  if (state === "loading") {
    return <p className="text-sm text-muted">Loading integrations...</p>;
  }
  if (state === "denied") {
    return (
      <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted">
        {denial === 403 ? (
          <>Only {name}&apos;s owner can manage its visibility.</>
        ) : miniApp ? (
          <>
            Sign in with the Farcaster account that owns {name}.{" "}
            <button
              type="button"
              onClick={async () => {
                if (await miniAppSignIn().catch(() => null)) window.location.reload();
              }}
              className="text-accent hover:underline"
            >
              Sign in with Farcaster
            </button>
          </>
        ) : (
          <>
            <Link href="/profile" className="text-accent hover:underline">
              Sign in with Farcaster
            </Link>{" "}
            as {name}&apos;s owner, then come back.
          </>
        )}
      </div>
    );
  }
  if (state === "error") {
    return <p className="text-sm text-red-400">Could not load integrations. Try again.</p>;
  }

  return (
    <section>
      <h2>What visitors see</h2>
      <p>Switch something off and it disappears from {name}&apos;s page. Nothing is deleted.</p>
      <ul className="set-list">
        {integrations.map((i) => {
          const visible = !hidden.has(i.id);
          return (
            <li key={i.id} className="py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.label}</span>
                <span className="block text-[15px] text-muted">
                  {i.connected ? i.value : `Not connected. ${i.sub}`}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={visible}
                aria-label={`Show ${i.label}`}
                onClick={() => toggle(i.id)}
                className="set-toggle"
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button type="button" onClick={save} disabled={saving} className="btn-spark disabled:opacity-60">
          {saving ? "Saving..." : "Save"}
        </button>
        <span role="status">
          {saved && <span className="text-accent">Saved. <Link href={`/c/${slug}`} className="underline">See the page</Link></span>}
          {failed && <span className="text-red-400">Could not save. Try again.</span>}
        </span>
      </div>
    </section>
  );
}
