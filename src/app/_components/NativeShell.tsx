"use client";

import { useEffect } from "react";
import { useLastPage } from "./useLastPage";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { boosterId } from "@/lib/boost-state";

// Marks <html data-shell="ios"> when Sparkz runs inside the iPhone app (the Capacitor
// shell that loads trysparkz.com). CSS in shell.css then hides the web-only chrome
// (marketing footer, hamburger menu, "Try Sparkz" button) and shows the bottom tab bar.
//
// Three signals, any one is enough:
// 1. Capacitor's native bridge reports a native platform.
// 2. The shell's user agent carries "SparkzApp" (capacitor.config.ts appendUserAgent).
// 3. "?shell=ios" in the URL, kept for the tab session, so the layout can be checked
//    in a desktop browser or a Vercel preview without a phone.
const KEY = "sparkz-shell";
const RECHECK_MS = 60_000;

export function isShell(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // no bridge: a normal browser tab
  }
  if (navigator.userAgent.includes("SparkzApp")) return true;
  try {
    const q = new URLSearchParams(window.location.search).get("shell");
    if (q === "ios") sessionStorage.setItem(KEY, "ios");
    if (q === "off") sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === "ios";
  } catch {
    return false;
  }
}

export default function NativeShell() {
  // App only: remember the page, reopen it on a fresh start (useLastPage.ts).
  useLastPage(isShell);
  useEffect(() => {
    if (isShell()) document.documentElement.dataset.shell = "ios";
    if (!Capacitor.isNativePlatform()) return;
    let stopped = false;
    // Who this phone is registered for. Checked again every minute, so a different person
    // signing in without a page load moves the phone to them. The server releases the old
    // registration (lib/push-device.ts); signing out releases it in /api/auth/logout.
    let registeredFor: string | null = null;
    let nextCheck = 0;
    let listening = false;
    let busy = false;
    const platform = Capacitor.getPlatform();
    if (platform !== "ios" && platform !== "android") return;
    const tryRegister = async () => {
      if (stopped || busy || Date.now() < nextCheck) return;
      busy = true;
      try {
        const auth = await fetch("/api/auth/me", { credentials: "include" });
        if (!auth.ok) return;
        const session = await auth.json() as { data?: { fid?: number | null; address?: string | null; accountId?: string | null } };
        const user = boosterId({ fid: session.data?.fid ?? null, address: session.data?.address ?? null, accountId: session.data?.accountId ?? null });
        if (!user) { registeredFor = null; nextCheck = 0; return; }
        if (user === registeredFor) { nextCheck = Date.now() + RECHECK_MS; return; }
        const configResponse = await fetch("/api/push/config", { credentials: "include" });
        const config = await configResponse.json() as { data?: { ios?: boolean; android?: boolean } };
        if (!config.data?.[platform]) return;
        const permission = await PushNotifications.checkPermissions();
        const granted = permission.receive === "granted" ? permission : await PushNotifications.requestPermissions();
        if (granted.receive !== "granted") { registeredFor = user; nextCheck = Date.now() + RECHECK_MS; return; }
        if (!listening) {
          await PushNotifications.addListener("registration", async ({ value }) => {
            const saved = await fetch("/api/push/device", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: value, platform }) }).catch(() => null);
            // Not saved: try again at the next check.
            if (!saved || saved.status >= 500) registeredFor = null;
          });
          await PushNotifications.addListener("registrationError", () => { /* notification setup is optional */ });
          listening = true;
        }
        // Set first: the registration event can arrive before register() resolves.
        registeredFor = user;
        nextCheck = Date.now() + RECHECK_MS;
        try { await PushNotifications.register(); } catch (error) { registeredFor = null; throw error; }
      } catch { /* push is optional; sign-in and the shell keep working */ }
      finally { busy = false; }
    };
    void tryRegister();
    const timer = window.setInterval(() => { void tryRegister(); }, 5000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, []);
  return null;
}
