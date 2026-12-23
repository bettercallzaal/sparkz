export type BoostrCrewMember = { fid: number; username: string; pfp: string | null; likes: number };
export type CrewSort = "likes" | "name";

export function filterAndSortBoostrCrew(
  crew: readonly BoostrCrewMember[],
  options: { sort?: CrewSort; query?: string } = {},
): BoostrCrewMember[] {
  const query = options.query?.trim().toLocaleLowerCase() ?? "";
  const rows = crew.filter((member) => {
    if (query && !member.username.toLocaleLowerCase().includes(query)) return false;
    return true;
  });
  return rows.sort((a, b) => options.sort === "name"
    ? a.username.localeCompare(b.username, undefined, { sensitivity: "base" }) || a.fid - b.fid
    : b.likes - a.likes || a.username.localeCompare(b.username, undefined, { sensitivity: "base" }) || a.fid - b.fid);
}

// One link per crew member to their Farcaster profile (ORD-1838, per-person detail).
// Built from the fid only, like FollowLists: a fid is a number Boostr returns, while a
// username is free text, so it never goes into a URL here. No valid fid, no link.
export function crewProfileHref(member: Pick<BoostrCrewMember, "fid">): string | null {
  return Number.isSafeInteger(member.fid) && member.fid > 0 ? `https://farcaster.xyz/~/profiles/${member.fid}` : null;
}
