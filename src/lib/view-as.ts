"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useProfile } from "@farcaster/auth-kit";
import { mergeSessionProfile } from "@/lib/session-profile";
import { clearBacked, noteRedirectSignIn } from "@/lib/auth-session-client";
import { boosterIds } from "@/lib/boost-state";

// "View as": lets an admin see Sparkz the way other people see it (Zaal, 2026-11-12:
// "a button to view as Zaal, view as guest, view as ZAO member").
//
// UI ONLY. This module changes what client components RENDER. It never touches the
// session cookie, never sends anything to the server, and grants nothing: every API
// route still decides from the real verified session (lib/session.ts, lib/auth.ts).
// So an admin viewing as Guest who taps Boost is still boosting as themself.
//
// The mode is honoured only while the server says the real session is an admin
// (/api/auth/me). For anyone else it is ignored, so a value planted in localStorage
// changes nothing.

export type ViewAs = "self" | "member" | "user" | "guest";

export const VIEW_AS_LABELS: Record<ViewAs, string> = {
  self: "Zaal (admin)",
  member: "ZAO member",
  user: "Signed in, not a member",
  guest: "Guest (signed out)",
};

const KEY = "sparkz_view_as";
const EVENT = "sparkz:view-as";

interface Me {
  fid: number | null;
  /** The session's verified wallet (Sign-In with Ethereum or a linked one), lowercased. */
  address: string | null;
  /** Any verified server session: a FID, a wallet, or a Sparkz account (lib/accounts.ts). */
  session: boolean;
  admin: boolean;
  writesOpen: boolean;
  alphaLock: boolean;
}

// One /api/auth/me read per page load, shared by every component.
let mePromise: Promise<Me> | null = null;
let meValue: Me | null = null;
const meListeners = new Set<() => void>();

function loadMe(): Promise<Me> {
  if (!mePromise) {
    noteRedirectSignIn();
    let ids: string[] | null = null;
    const mine: Promise<Me> = fetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => {
        if (j?.ok && j.data) ids = boosterIds(j.data);
        return j;
      })
      .then((j) => ({
        fid: j?.ok && typeof j.data?.fid === "number" ? j.data.fid : null,
        address: j?.ok && typeof j.data?.address === "string" ? j.data.address.toLowerCase() : null,
        session: Boolean(
          j?.ok && (typeof j.data?.fid === "number" || j.data?.address || j.data?.accountId),
        ),
        admin: Boolean(j?.ok && j.data?.admin),
        // Older servers did not send it: assume open, so nothing is hidden by mistake.
        writesOpen: j?.ok && typeof j.data?.writesOpen === "boolean" ? j.data.writesOpen : true,
        alphaLock: Boolean(j?.ok && j.data?.alphaLock),
      }))
      .catch(() => ({ fid: null, address: null, session: false, admin: false, writesOpen: true, alphaLock: false }))
      .then((me) => {
        // A newer read has started (refreshMe): its answer counts, not this one.
        if (mePromise !== mine) return me;
        // The header asks on every page, so an account change by a redirect or reload
        // (Apple, Google, GitHub, email) drops the last account's Backed lists here.
        if (ids) clearBacked(ids);
        meValue = me;
        meListeners.forEach((l) => l());
        return me;
      });
    mePromise = mine;
  }
  return mePromise;
}

/**
 * Ask the server again who is signed in. Call after a sign-in that does not reload the page,
 * or the header keeps saying "Sign in" until the next load (Collin, 22 Dec 2026).
 */
export function refreshMe(): Promise<unknown> {
  mePromise = null;
  return loadMe();
}

function subscribeMe(l: () => void) {
  meListeners.add(l);
  return () => meListeners.delete(l);
}

function readMode(): ViewAs {
  try {
    const v = localStorage.getItem(KEY);
    return v === "member" || v === "user" || v === "guest" ? v : "self";
  } catch {
    return "self";
  }
}

function subscribeMode(l: () => void) {
  window.addEventListener(EVENT, l);
  window.addEventListener("storage", l);
  return () => {
    window.removeEventListener(EVENT, l);
    window.removeEventListener("storage", l);
  };
}

export function setViewAs(mode: ViewAs): void {
  try {
    if (mode === "self") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
  } catch {
    // Storage blocked: the switch simply does not stick.
  }
  window.dispatchEvent(new Event(EVENT));
}

export interface Viewer {
  /** /api/auth/me has answered. */
  ready: boolean;
  /** The REAL server-verified admin flag. Only this decides whether View-as shows. */
  realAdmin: boolean;
  /** The mode in effect (always "self" unless realAdmin). */
  viewAs: ViewAs;
  /** What the UI should treat as the signed-in FID (null for Guest). */
  fid: number | null;
  /** The signed-in wallet, lowercased (null for Guest or a session without one). Owns a
   *  Hearth whose owner_wallet matches, with no Farcaster (lib/can-manage.ts). */
  address: string | null;
  signedIn: boolean;
  /**
   * A verified server session of any kind: Farcaster, a wallet, or Apple, Google, GitHub or
   * email (which have no FID). Boost keys on this, since the server takes the identity
   * from the session, not from the FID.
   */
  hasSession: boolean;
  /** Admin-only UI should key off this, so viewing as someone else hides it. */
  admin: boolean;
  /** True only in the ZAO member view; false or null otherwise (unknown for real). */
  member: boolean | null;
  /** Public write actions (Boost, join the team) are open to this viewer. Guest view
   *  shows what a signed-out visitor sees. */
  writesOpen: boolean;
}

export function useViewer(): Viewer {
  useEffect(() => {
    loadMe();
  }, []);
  const me = useSyncExternalStore(subscribeMe, () => meValue, () => null);
  const stored = useSyncExternalStore(subscribeMode, readMode, () => "self" as ViewAs);

  const realAdmin = Boolean(me?.admin);
  const viewAs: ViewAs = realAdmin ? stored : "self";
  const realFid = me?.fid ?? null;
  const realWritesOpen = me?.writesOpen ?? true;

  if (viewAs === "guest") {
    return {
      ready: !!me,
      realAdmin,
      viewAs,
      fid: null,
      address: null,
      signedIn: false,
      hasSession: false,
      admin: false,
      member: false,
      // What a signed-out visitor gets: closed while the alpha lock is on.
      writesOpen: !(me?.alphaLock ?? false),
    };
  }
  if (viewAs === "member" || viewAs === "user") {
    return {
      ready: !!me,
      realAdmin,
      viewAs,
      fid: realFid,
      address: me?.address ?? null,
      signedIn: realFid !== null,
      hasSession: Boolean(me?.session),
      admin: false,
      member: viewAs === "member",
      writesOpen: realWritesOpen,
    };
  }
  return {
    ready: !!me,
    realAdmin,
    viewAs,
    fid: realFid,
    address: me?.address ?? null,
    signedIn: realFid !== null,
    hasSession: Boolean(me?.session),
    admin: realAdmin,
    member: null,
    writesOpen: realWritesOpen,
  };
}

// Drop-in for auth-kit's useProfile(): same shape. An admin viewing as Guest gets the
// signed-out shape; and when auth-kit has no client state (the app or page was reopened)
// but the server session is valid, the session's FID counts as signed in
// (lib/session-profile.ts). Components that branch on isAuthenticated/profile use this.
export function useViewerProfile(): ReturnType<typeof useProfile> {
  const real = useProfile();
  const viewer = useViewer();
  return mergeSessionProfile(real as unknown as Parameters<typeof mergeSessionProfile>[0], viewer) as unknown as ReturnType<typeof useProfile>;
}
