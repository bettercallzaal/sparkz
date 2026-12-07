// Linking a Discord account to a wallet for hat roles (iman-desk #251, Zaal 6 Dec 2026).
// The PlugZ bot hands the member a link with their Discord id and a one-time code; this
// page has their own wallet sign the message below, and the member pastes the result back
// into Discord. PlugZ rebuilds the same message and checks the signature itself, then
// reads which hats that wallet holds. Sparkz stores nothing and holds no key.
//
// PlugZ (ZAODEVZ/zao-guide) builds this exact text too: change both or neither.

export const DISCORD_ID = /^\d{17,20}$/;
export const LINK_CODE = /^[A-Za-z0-9]{8,32}$/;

export function discordLinkMessage(discordId: string, code: string): string {
  return [
    "Link my Discord account to this wallet for ZAO hat roles.",
    `Discord: ${discordId}`,
    `Code: ${code}`,
    "This only proves the wallet is mine. It sends nothing and costs nothing.",
  ].join("\n");
}

// What the member pastes back into Discord: the wallet address and its signature, joined by
// a dot so it is one thing to copy.
export function linkReply(address: string, signature: string): string {
  return `${address.toLowerCase()}.${signature}`;
}
