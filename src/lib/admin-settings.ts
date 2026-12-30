import { cachedPublicRead } from "@/lib/public-cache";
import { getServiceClient } from "@/lib/supabase/server";
import { iosBetaUrl } from "@/lib/ios-beta";

// Public runtime value with an environment fallback for first deploy/migration rollout.
export async function publicTestflightUrl(): Promise<string | null> {
  try {
    const data = await cachedPublicRead("testflight_url", async () => {
      const { data, error } = await getServiceClient().from("admin_settings")
        .select("setting_value").eq("setting_key", "testflight_url").maybeSingle();
      if (error) throw error;
      return data;
    });
    if (data) return iosBetaUrl(typeof data.setting_value === "string" ? data.setting_value : "");
  } catch (error) {
    // During rollout the table may not exist on the deployed database yet.
    console.warn("[sparkz:admin-settings.read] falling back to environment", error);
  }
  return iosBetaUrl();
}
