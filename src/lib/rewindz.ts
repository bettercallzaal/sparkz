import { z } from "zod";

const periodSchema = z.string().regex(/^(2026|2026-(0[1-9]|1[0-2]))$/);

export function parseRewindzPeriod(value: string | null): { start: string; end: string; label: string } | null {
  const parsed = periodSchema.safeParse(value ?? "2026");
  if (!parsed.success) return null;
  const period = parsed.data;
  const start = period.length === 4 ? `${period}-01-01` : `${period}-01`;
  const [year, month] = period.split("-").map(Number);
  const end = period.length === 4
    ? `${year + 1}-01-01`
    : month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { start, end, label: period.length === 4 ? `Your ${period} Rewindz` : `Your ${new Date(`${period}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" })} ${year} Rewindz` };
}

export type RewindzCard = { title: string; value: number; detail: string };

