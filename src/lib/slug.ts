// One slug rule for the whole app. Safe to import from client components.
// Lowercase, runs of anything that is not a-z or 0-9 become one "-", no "-" at either end,
// cut to `max` characters (48 by default), and `fallback` when nothing is left.
export function slugify(s: string, opts: { max?: number; fallback?: string } = {}): string {
  const { max = 48, fallback = "" } = opts;
  const slug = s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    // Cutting can land on a "-", so trim the end again.
    .replace(/-+$/, "");
  return slug || fallback;
}
