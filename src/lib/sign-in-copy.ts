// The plain sentence on the home page that says what to do first, naming only the ways to
// sign in that are switched on (enabledProviders in lib/sign-in-providers.ts). Farcaster is
// always on, and so is a crypto wallet. Pure, so it is tested without a server.

const NAMES = { apple: "Apple", google: "Google", github: "GitHub", email: "email" } as const;
const ORDER = ["apple", "google", "github", "email"] as const;

export function signInWaysSentence(providers: Partial<Record<(typeof ORDER)[number], boolean>>): string {
  const names = [...ORDER.filter((p) => providers[p]).map((p) => NAMES[p]), "a crypto wallet", "Farcaster"];
  const list = `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return `Find a Hearth you believe in and boost it. It is free, and you can sign in with ${list}.`;
}
