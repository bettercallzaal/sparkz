import type { NextRequest } from "next/server";
import { handleSupport } from "@/lib/partner-songchainn-support";

// POST /api/partners/songchainn/support - a signed-in person backs a SONGCHAINN song or
// artist from Sparkz, and it counts on SONGCHAINN too. See lib/partner-songchainn-support.ts.
export async function POST(req: NextRequest) {
  return handleSupport(req);
}
