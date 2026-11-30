import type { NextRequest } from "next/server";
import { ok, serverError } from "@/lib/http";
import { pushConfigured } from "@/lib/push";

export async function GET(_req: NextRequest) {
  try { return ok({ ios: pushConfigured("ios"), android: pushConfigured("android") }); }
  catch (err) { return serverError(err, "push.config.GET"); }
}
