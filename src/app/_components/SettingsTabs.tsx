"use client";

import { useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import "../settings.css";

// One tab per type of setting (Zaal, 27 Dec 2026: "make diff tabs for diff types of
// settings"). Used by Me (/profile) and by a Hearth's settings (/c/[slug]/settings).
// A side list on a computer, a row of icons on a phone. Every pane stays mounted, so
// something half typed is still there after looking at another tab. The chosen tab lives
// in the hash (#tab-wallet), like HearthTabs, so it survives a reload and can be linked to.
export type SettingsIcon = "me" | "wallet" | "friends" | "key" | "lock" | "page" | "spark" | "eye" | "share" | "backers" | "more";
export type SettingsPane = { id: string; label: string; hint: string; icon: SettingsIcon; content: ReactNode };

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
const readTab = () => (window.location.hash.startsWith("#tab-") ? window.location.hash.slice(5) : "");
const serverTab = () => "";

export function openSettingsTab(id: string) {
  history.replaceState(null, "", `#tab-${id}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export default function SettingsTabs({ label, panes }: { label: string; panes: SettingsPane[] }) {
  const chosen = useSyncExternalStore(subscribe, readTab, serverTab);
  const at = Math.max(0, panes.findIndex((p) => p.id === chosen));

  // A real link, so a tap made before the page is ready is kept in the address and opens then.
  function onTab(e: MouseEvent, id: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openSettingsTab(id);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === " ") {
      e.preventDefault();
      (e.target as HTMLElement).click();
      return;
    }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? panes.length - 1 : step ? (at + step + panes.length) % panes.length : null;
    if (to === null) return;
    e.preventDefault();
    openSettingsTab(panes[to].id);
    document.getElementById(`set-tab-${panes[to].id}`)?.focus();
  }

  return (
    <div className="set-grid">
      <div
        role="tablist"
        aria-label={label}
        className="set-tabs"
        onKeyDown={onKey}
        style={{ "--at": at, "--n": panes.length } as React.CSSProperties}
      >
        <span className="set-ember" aria-hidden />
        {panes.map((p, i) => (
          <a
            key={p.id}
            href={`#tab-${p.id}`}
            role="tab"
            id={`set-tab-${p.id}`}
            aria-selected={i === at}
            aria-controls={`set-pane-${p.id}`}
            tabIndex={i === at ? 0 : -1}
            onClick={(e) => onTab(e, p.id)}
          >
            <Icon name={p.icon} />
            <span className="set-tab-words">
              <b>{p.label}</b>
              <small>{p.hint}</small>
            </span>
          </a>
        ))}
      </div>
      <div className="min-w-0">
        {panes.map((p, i) => (
          <div key={p.id} role="tabpanel" id={`set-pane-${p.id}`} aria-labelledby={`set-tab-${p.id}`} hidden={i !== at} className="set-pane">
            {p.content}
          </div>
        ))}
      </div>
    </div>
  );
}

const PATHS: Record<SettingsIcon, string> = {
  me: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  wallet: "M4 7h15a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11M16 13.5h.01",
  friends: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.500 20a6.500 6.500 0 0 1 13 0M16 4.300a3.500 3.500 0 0 1 0 6.400M18.500 14.500a6.500 6.500 0 0 1 3 5.500",
  key: "M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h9M18 12v4",
  lock: "M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1ZM8 11V8a4 4 0 0 1 8 0v3",
  page: "M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4",
  spark: "M12 3c1 4 5 5.500 5 10.500a5 5 0 0 1-10 0C7 11 8.500 10 9 8c1.500.500 2 1.500 2 2.500C12 9 12.500 6 12 3Z",
  eye: "M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  share: "M12 15V3M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6",
  backers: "M12 20S4 15.500 4 9.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15.500 12 20 12 20Z",
  more: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
};

function Icon({ name }: { name: SettingsIcon }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
