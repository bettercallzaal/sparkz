import { ok, serverError } from "@/lib/http";
import { pushConfigured } from "@/lib/push";

export async function GET() {
  try { return ok({ ios: pushConfigured("ios"), android: pushConfigured("android") }); }
  catch (err) { return serverError(err, "push.config.GET"); }
}
