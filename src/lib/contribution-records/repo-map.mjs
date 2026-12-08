// The trusted repository -> Hearth mapping for contribution records, kept in source
// control so adding or changing a configured repository is a reviewed change, not a
// database edit. The webhook and the backfill record a merged pull request only when
// its repository is listed here AND the Hearth row in the database carries the same
// slug and the same repo metadata. A repository missing from this list is ignored,
// however the database is configured.
//
// To configure a repository: add one entry here in a pull request, and make sure the
// Hearth exists with that slug and metadata repo_owner / repo_name set to the same
// owner and name.

export const REPO_HEARTH_MAP = [{ repo: "bettercallzaal/sparkz", hearthSlug: "sparkz" }];

// The configured Hearth slug for a repository, or null when the repository is not
// configured here or is listed more than once. Matching is case-insensitive because
// GitHub owner and repository names are.
export function hearthSlugForRepo(repo, map = REPO_HEARTH_MAP) {
  if (typeof repo !== "string") return null;
  const wanted = repo.trim().toLowerCase();
  const matches = map.filter((entry) => entry.repo.toLowerCase() === wanted);
  return matches.length === 1 ? matches[0].hearthSlug : null;
}
