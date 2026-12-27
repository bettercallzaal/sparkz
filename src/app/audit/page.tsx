"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Hearth } from "@/lib/supabase/types";
import {
  GATE_LABELS,
  type GateKey,
  type GateVerdict,
  type OssHearthMetadata,
} from "@/lib/brand-audit/types";
import AdminSignIn from "@/app/_components/AdminSignIn";
import { api, ApiError } from "@/lib/api-client";
import "../pages.css";
import "../words.css";

const GATE_ORDER: GateKey[] = [
  "earn",
  "measurable",
  "proprietary_data",
  "testable_30d",
];
const NEXT: Record<GateVerdict, GateVerdict> = {
  unknown: "pass",
  pass: "fail",
  fail: "unknown",
};
const DOT: Record<GateVerdict, string> = {
  pass: "bg-green-500",
  fail: "bg-red-500",
  unknown: "bg-zinc-600",
};

export default function AuditPage() {
  const [hearths, setHearths] = useState<Hearth[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);

  const load = useCallback(async () => {
    try {
      // The admin list: the public one carries only allowlisted metadata (lib/sanitize.ts),
      // so it has no repo facts and no audit notes.
      const all = await api<Hearth[]>("/api/capsules?review=all");
      setHearths(all.filter((c) => c.type === "oss"));
      setLoaded(true);
    } catch (e) {
      setLoaded(false);
      if (e instanceof ApiError && (e.status === 401 || e.status === 503)) setNeedsAuth(true);
      else setErr(e instanceof Error ? e.message : "load failed");
    }
  }, []);

  useEffect(() => {
    // Intentional data-fetch-on-mount; load() owns its own state updates.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const handleAuth = (e: unknown) => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 503)) {
      setNeedsAuth(true);
      return true;
    }
    return false;
  };

  const importRepo = async () => {
    if (!ref.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/api/capsules/import-repo", { ref: ref.trim() });
      setRef("");
      await load();
    } catch (e) {
      if (!handleAuth(e)) setErr(e instanceof Error ? e.message : "import failed");
    } finally {
      setBusy(false);
    }
  };

  const cycleGate = async (c: Hearth, key: GateKey) => {
    const meta = c.metadata as OssHearthMetadata;
    const cur = meta.audit_result?.gates?.[key] ?? "unknown";
    try {
      await api("/api/audit", {
        hearth_id: c.id,
        gates: { [key]: NEXT[cur] },
      });
      await load();
    } catch (e) {
      if (!handleAuth(e)) setErr(e instanceof Error ? e.message : "audit failed");
    }
  };

  return (
    <main className="pg pg-top">
      <h1>Brand audit</h1>
      <p className="pg-lead mb-8">
        Turn a ZAO repo into a Hearth. Back to{" "}
        <Link href="/" className="pg-link">
          Home
        </Link>
        .
      </p>

      {err && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {err}
        </div>
      )}

      {needsAuth && (
        <section className="mb-6">
          <AdminSignIn
            onSignedIn={() => {
              setNeedsAuth(false);
              setErr(null);
              void load();
            }}
          />
        </section>
      )}

      <section className="mb-14 max-w-xl">
        <h2 className="mb-4 text-2xl font-bold tracking-tight">Import a ZAO repo as a Hearth candidate</h2>
        <input
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && ref.trim() && importRepo()}
          placeholder="owner/repo or github.com URL"
          aria-label="Repo to import"
          className="mb-3"
        />
        <button
          onClick={importRepo}
          disabled={busy || !ref.trim()}
          className="btn-spark disabled:opacity-40"
        >
          {busy ? "Importing..." : "Import + scan"}
        </button>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold tracking-tight">OSS Hearth candidates</h2>
        {loaded && hearths.length === 0 && (
          <p className="text-muted">None yet. Import a repo above.</p>
        )}
        <ul className="space-y-4">
          {hearths.map((c) => {
            const meta = c.metadata as OssHearthMetadata;
            const gates = meta.audit_result?.gates ?? {};
            return (
              <li key={c.id} className="border-t border-border pt-6 pb-4">
                <div className="flex items-center justify-between">
                  <a
                    href={meta.repo_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-2xl font-bold tracking-tight hover:text-accent"
                  >
                    {meta.repo_owner}/{meta.repo_name}
                  </a>
                  <span className="text-base text-muted">
                    {meta.stars ?? 0} stars - {meta.contributors?.length ?? 0} contributors
                  </span>
                </div>
                {c.bio && <p className="mt-1 text-muted">{c.bio}</p>}

                <div className="mt-3 space-y-1.5">
                  {GATE_ORDER.map((key) => (
                    <button
                      key={key}
                      onClick={() => cycleGate(c, key)}
                      className="flex min-h-12 w-full items-center gap-3 text-left text-base hover:text-accent"
                    >
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[(gates as Record<GateKey, GateVerdict>)[key] ?? "unknown"]}`}
                      />
                      <span className="flex-1">{GATE_LABELS[key]}</span>
                      <span className="text-muted">
                        {(gates as Record<GateKey, GateVerdict>)[key] ?? "unknown"}
                      </span>
                    </button>
                  ))}
                </div>
                {meta.contributors?.length > 0 && (
                  <p className="mt-3 text-base text-muted">
                    top: {meta.contributors.slice(0, 6).map((x) => x.login).join(", ")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
