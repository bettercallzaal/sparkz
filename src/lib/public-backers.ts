import { backerFid } from "./activity";
import { linkedBackerIds } from "./backer-ids";
import { getProfile } from "./hypersnap";
import { personPrivateRow, privacyRows, privateLabel, SUPPORTER, type PrivacyRow } from "./backer-privacy-rows";
import { visibleNicknames, type Viewer } from "./profile-privacy-server";

// ORD-1710, Zaal 10 Dec 2026: Sparkz is not private by default. On public surfaces (the
// Hearth page Backers tab, the live activity feed) a backer shows by their Farcaster name.
// Private is opt-in: a person who turns it on shows as "user #N", a stable number per
// person, never a wallet, email or FID. A backer with no readable Farcaster name, and any
// raw identifier, stays "a supporter".

export { SUPPORTER, type PrivacyRow };

// Pure: the public label for one backer.
// privacy: this backer id's row, if any. name: the Farcaster username read for its
// verified FID (or the FID its account links to), never one the client sent.
// nickname: the ORD-1176 nickname, only when this viewer may see it.
export function publicBackerLabel(
  backerId: string,
  privacy: PrivacyRow | undefined,
  name: string | null,
  nickname: string | null = null,
): string {
  if (privacy?.private) return privateLabel(privacy);
  if (nickname) return nickname;
  if (name) return `@${name}`;
  if (backerId.startsWith("@")) return backerId; // a public @handle, as before
  return SUPPORTER;
}

// Labels for many backer ids at once, each judged across all of that person's linked ids:
// private on any of them is private on all, under one number (the lowest). If the linked
// ids or the privacy rows can't be read, every backer shows as "a supporter" (fail closed:
// a private person is never named because a read failed).
// viewer: every id of the person looking, which decides which nicknames are visible. A
// failed nickname read only means the @name shows, as it would with no nickname.
export async function publicBackerLabels(
  backerIds: readonly string[],
  viewer: Viewer = null,
): Promise<Map<string, string>> {
  const ids = [...new Set(backerIds)];
  let linked: Map<string, string[]>;
  let rows: Map<string, PrivacyRow>;
  try {
    linked = await linkedBackerIds(ids);
    rows = await privacyRows([...new Set([...linked.values()].flat())]);
  } catch (err) {
    console.warn("public-backers: privacy read failed, every backer shows as 'a supporter'", err);
    return new Map(ids.map((id) => [id, SUPPORTER]));
  }
  const privacy = new Map<string, PrivacyRow>();
  const fidOf = new Map<string, number>();
  for (const id of ids) {
    const person = linked.get(id) ?? [id];
    const hidden = personPrivateRow(id, person, rows);
    if (hidden) {
      privacy.set(id, hidden);
      continue;
    }
    const fid = backerFid(id) ?? person.map(backerFid).find((f) => f !== null) ?? null;
    if (fid !== null) fidOf.set(id, fid);
  }
  const nicknames = await visibleNicknames(
    viewer,
    ids.filter((id) => !privacy.has(id)),
    linked,
  ).catch((err) => {
    console.warn("public-backers: nickname read failed, backers show by Farcaster name", err);
    return new Map<string, string>();
  });
  const names = new Map<number, string>();
  await Promise.all(
    [...new Set(fidOf.values())].map(async (fid) => {
      const p = await getProfile(fid).catch(() => null);
      if (p?.username) names.set(fid, p.username);
    }),
  );
  return new Map(
    ids.map((id) => {
      const fid = fidOf.get(id);
      const name = fid === undefined ? null : names.get(fid) ?? null;
      return [id, publicBackerLabel(id, privacy.get(id), name, nicknames.get(id) ?? null)];
    }),
  );
}
