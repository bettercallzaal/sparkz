import { loadPublicHearthsResult } from "@/lib/public-hearths";
import type { SceneSpark } from "./HearthScene";

// Real data only: the public Hearth names the app already loads for the home page.
// When the list is unavailable, the scene shows the Hearth alone and the page says the
// list could not be loaded.
export async function loadScene(): Promise<{ sparks: SceneSpark[]; total: number; unavailable: boolean }> {
  const list = await loadPublicHearthsResult();
  return {
    sparks: list.hearths.map((h) => ({ slug: h.slug, name: h.name })),
    total: list.hearths.length,
    unavailable: list.status === "unavailable",
  };
}
