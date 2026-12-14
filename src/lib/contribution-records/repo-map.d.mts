export type RepoHearthEntry = { repo: string; hearthSlug: string };
export const REPO_HEARTH_MAP: RepoHearthEntry[];
export function hearthSlugForRepo(repo: string, map?: RepoHearthEntry[]): string | null;
