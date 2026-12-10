import type { NextRequest } from "next/server";
import { handleAttach } from "@/lib/partner-songchainn-attach";

// POST /api/partners/songchainn/token - songchainn.xyz attaches the artist token it launched
// on Clanker V5 to that artist's Hearth. See lib/partner-songchainn-attach.ts.
export async function POST(req: NextRequest) {
  return handleAttach(req);
}
