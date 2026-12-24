import { getServiceClient } from "@/lib/supabase/server";

// The first free Hearth slug: base, base-2, base-3 ... then base-<time> as a last resort.
// A failed read throws: it must never pass as "this slug is free".
export async function uniqueSlug(
  supabase: ReturnType<typeof getServiceClient>,
  base: string,
  tries = 50,
): Promise<string> {
  for (let n = 0; n < tries; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    const { data, error } = await supabase
      .from("hearths")
      .select("id")
      .eq("slug", candidate)
      .maybeSingle();
    if (error) throw error;
    if (!data) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}
