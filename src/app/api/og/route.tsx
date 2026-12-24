import { ImageResponse } from "next/og";
import { getServiceClient } from "@/lib/supabase/server";
import { isPublicReview } from "@/lib/sanitize";
import type { NextRequest } from "next/server";
import { sessionClaims } from "@/lib/session";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/blocked-by-owner";
import { loadOgHearth } from "@/lib/og-hearth";
import { capOgText, OG_SUBTITLE_MAX, OG_TITLE_MAX } from "@/lib/og-text";

// Branded 3:2 card - the Farcaster Mini App embed image + default OG/share image.
// Two modes:
//   ?slug=<hearth>       -> a live Hearth card (name, type, status, stats, fc)
//   ?title=..&subtitle=.. -> a generic card (landing, /explore, etc.)
export const dynamic = "force-dynamic";

const V = "#e8c66a"; // gold - primary brand
const A = "#ffd700"; // bright gold - highlight

function Flame({ size = 96 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <defs>
        <linearGradient id="f" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={A} />
          <stop offset="0.5" stopColor={V} />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
      </defs>
      <path
        fill="url(#f)"
        d="M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z"
      />
    </svg>
  );
}

function Card({
  eyebrow,
  title,
  subtitle,
  chips,
  stats,
}: {
  eyebrow?: string;
  title: string;
  subtitle: string;
  chips?: { label: string; color: string }[];
  stats?: { n: string | number; label: string }[];
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "80px",
        background: "radial-gradient(1200px 700px at 28% -10%, #3a2b0d 0%, #0a0908 62%)",
        color: "#f6f3ec",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "22px" }}>
        <Flame size={84} />
        <div style={{ fontSize: 36, letterSpacing: "0.32em", color: V, textTransform: "uppercase" }}>
          {eyebrow ?? "Sparkz"}
        </div>
      </div>

      <div style={{ display: "flex", fontSize: 88, fontWeight: 700, marginTop: 34, lineHeight: 1.02, maxWidth: 1000 }}>
        {capOgText(title, OG_TITLE_MAX)}
      </div>

      {chips && chips.length > 0 && (
        <div style={{ display: "flex", gap: "16px", marginTop: 30 }}>
          {chips.map((c) => (
            <div
              key={c.label}
              style={{
                display: "flex",
                fontSize: 26,
                padding: "8px 22px",
                borderRadius: 999,
                border: `2px solid ${c.color}`,
                color: c.color,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              {c.label}
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", fontSize: 36, color: "#a8a29e", marginTop: 28, maxWidth: 1000 }}>
        {capOgText(subtitle, OG_SUBTITLE_MAX)}
      </div>

      {stats && stats.length > 0 && (
        <div style={{ display: "flex", gap: "64px", marginTop: 44 }}>
          {stats.map((s) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 66, fontWeight: 700, color: A }}>{s.n}</div>
              <div style={{ display: "flex", fontSize: 26, color: "#78716c", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                {s.label}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug");
  const size = { width: 1200, height: 800 } as const;
  // A card that depends on who is asking (a Hearth whose owner blocked the viewer shows the
  // generic card) must not sit in a shared cache. Every ?slug= answer, found or not, gets
  // the same private header so the headers do not tell the two apart.
  const slugSize = { ...size, headers: { ...PRIVATE_NO_STORE_HEADERS } };

  if (slug) {
    try {
      // A blocked viewer and a missing slug both come back null (loadOgHearth), so they get the
      // same generic card. A pending or rejected Hearth gets the generic card too, never its own
      // name and bio (security review, 3 Dec 2026: a rejected spam Hearth still got a share card).
      const c = await loadOgHearth(slug, sessionClaims(req));
      if (c && isPublicReview(c.metadata)) {
        const supabase = getServiceClient();
        const [{ count: backers }, { data: boostRows }] = await Promise.all([
          supabase.from("hearth_backers").select("id", { count: "exact", head: true }).eq("hearth_id", c.id),
          supabase.from("hearth_backers").select("id").eq("hearth_id", c.id).eq("kind", "boost"),
        ]);
        const meta = (c.metadata ?? {}) as Record<string, unknown>;
        const fc = meta.farcaster as { channel?: string; username?: string } | undefined;
        const fcLabel = fc?.channel ? `/${fc.channel}` : fc?.username ? `@${fc.username}` : null;

        return new ImageResponse(
          (
            <Card
              eyebrow="Sparkz Hearth"
              title={c.name}
              subtitle={c.bio ?? "Back the work. Show up."}
              chips={[
                { label: c.type, color: V },
                { label: c.status, color: A },
                ...(fcLabel ? [{ label: fcLabel, color: "#f472b6" }] : []),
              ]}
              stats={[
                { n: backers ?? 0, label: "backers" },
                { n: boostRows?.length ?? 0, label: "boosts" },
              ]}
            />
          ),
          slugSize,
        );
      }
    } catch (err) {
      // Fall through to the generic card, but say why.
      console.warn("[sparkz:og] Hearth card failed, serving the generic card:", err);
    }
    const t = searchParams.get("title") ?? "Sparkz";
    const st = searchParams.get("subtitle") ?? "Light a Hearth, grow it with sparks.";
    return new ImageResponse(<Card title={t} subtitle={st} />, slugSize);
  }

  const title = searchParams.get("title") ?? "Sparkz";
  const subtitle = searchParams.get("subtitle") ?? "Light a Hearth, grow it with sparks.";
  return new ImageResponse(<Card title={title} subtitle={subtitle} />, size);
}
