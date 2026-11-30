import { Capacitor } from "@capacitor/core";

export type ShareInput = { title?: string; text?: string; url: string };
export type SharePorts = {
  native: boolean;
  nativeShare: (input: ShareInput) => Promise<void>;
  webShare?: (input: ShareInput) => Promise<void>;
  copy: (url: string) => Promise<void>;
};

export async function shareWith(input: ShareInput, ports: SharePorts): Promise<"native" | "web" | "copy"> {
  if (ports.native) {
    try { await ports.nativeShare(input); return "native"; } catch { /* fall through */ }
  }
  if (ports.webShare) {
    try { await ports.webShare(input); return "web"; } catch { /* fall through */ }
  }
  await ports.copy(input.url);
  return "copy";
}

export async function shareLink(input: ShareInput): Promise<"native" | "web" | "copy"> {
  const native = Capacitor.isNativePlatform();
  return shareWith(input, {
    native,
    nativeShare: async (value) => {
      const { Share } = await import("@capacitor/share");
      await Share.share({ ...value, dialogTitle: value.title });
    },
    ...(typeof navigator !== "undefined" && navigator.share ? { webShare: (value: ShareInput) => navigator.share(value) } : {}),
    copy: async (url) => { await navigator.clipboard.writeText(url); },
  });
}
