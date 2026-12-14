// Browser side of the { ok, data, error } JSON shape that lib/http.ts sends.
// Safe to import from client components. One place for every admin and audit page.

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function send(url: string, body?: unknown) {
  const res = await fetch(
    url,
    body === undefined
      ? undefined
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  // A non-JSON reply (a crash page, a proxy error) reads as a failed request, not a parse crash.
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: unknown; error?: string };
  return { res, json };
}

// GET without a body, POST with one. Throws ApiError when the server says no.
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const { res, json } = await send(url, body);
  if (!json.ok) throw new ApiError(res.status, json.error ?? "request failed");
  return json.data as T;
}

// Same request, but hands back the outcome instead of throwing.
export async function apiResult<T>(
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const { res, json } = await send(url, body);
  return { ok: !!json.ok, status: res.status, data: json.data as T | undefined, error: json.error };
}
