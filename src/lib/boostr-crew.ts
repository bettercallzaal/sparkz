export type BoostrCrewMember = { fid: number; username: string; pfp: string | null; likes: number };
export type CrewSort = "likes" | "name";

export function filterAndSortBoostrCrew(
  crew: readonly BoostrCrewMember[],
  options: { sort?: CrewSort; query?: string; backer?: "yes" | "no"; backerFids?: ReadonlySet<string> } = {},
): BoostrCrewMember[] {
  const query = options.query?.trim().toLocaleLowerCase() ?? "";
  const rows = crew.filter((member) => {
    if (query && !member.username.toLocaleLowerCase().includes(query)) return false;
    if (options.backer && options.backerFids) {
      const isBacker = options.backerFids.has(String(member.fid));
      if ((options.backer === "yes") !== isBacker) return false;
    }
    return true;
  });
  return rows.sort((a, b) => options.sort === "name"
    ? a.username.localeCompare(b.username, undefined, { sensitivity: "base" }) || a.fid - b.fid
    : b.likes - a.likes || a.username.localeCompare(b.username, undefined, { sensitivity: "base" }) || a.fid - b.fid);
}
