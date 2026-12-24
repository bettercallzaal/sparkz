// An in-memory stand-in for the service client, for route tests only (never imported by
// app code). It answers the small supabase-js surface Sparkz routes use: from().select()
// .eq().in().ilike().order().limit().single().maybeSingle(), insert(...).select().single(),
// update(...).eq().lt().gt().select() and delete().eq().select(). lt and gt compare with
// JavaScript < and >, which matches Postgres for numbers and for ISO timestamps written by
// toISOString(). Each query runs in one synchronous step when awaited, so a conditional
// update here is atomic the way one UPDATE statement is in Postgres. Results are
// { data, error } like the real client.
type Row = Record<string, unknown>;
type Filter = { col: string; op: "eq" | "in" | "ilike" | "lt" | "gt" | "gte" | "is"; v: unknown };

export type FakeTables = Record<string, Row[]>;

// PostgREST's max-rows: a select returns at most this many rows whatever .limit() asks for
// (Supabase defaults to 1000). Null is no cap. Tests set it low to prove a route pages.
let maxRows: number | null = null;
export function setFakeMaxRows(n: number | null): void {
  maxRows = n;
}

// Optional unique constraints, as column lists per table. An insert that repeats a key answers
// Postgres' error 23505 (unique_violation) and stores nothing, like the real database.
export type FakeUnique = Record<string, string[][]>;

// A Postgres ILIKE pattern as a case-insensitive RegExp: % and _ are wildcards, and a
// backslash makes the next character literal.
function likeRegex(pattern: string): RegExp {
  const lit = (ch: string) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\" && i + 1 < pattern.length) out += lit(pattern[++i]);
    else if (c === "%") out += ".*";
    else if (c === "_") out += ".";
    else out += lit(c);
  }
  return new RegExp(`^${out}$`, "is");
}

class FakeQuery implements PromiseLike<{ data: unknown; error: null | { message: string; code?: string } }> {
  private filters: Filter[] = [];
  private mode: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | null = null;
  private orderCol: string | null = null;
  private asc = true;
  private limitN: number | null = null;
  private one: "single" | "maybe" | null = null;

  private tables: FakeTables;
  private table: string;

  private unique: string[][];

  constructor(tables: FakeTables, table: string, unique: FakeUnique = {}) {
    this.unique = unique[table] ?? [];
    this.tables = tables;
    this.table = table;
  }

  // select(cols, { count: "exact", head: true }) answers with a count (and no rows when head).
  private countMode: null | "rows" | "head" = null;
  select(_cols?: string, opts?: { count?: string; head?: boolean }): this {
    if (opts?.count) this.countMode = opts.head ? "head" : "rows";
    return this;
  }
  insert(row: Row): this { this.mode = "insert"; this.payload = row; return this; }
  update(row: Row): this { this.mode = "update"; this.payload = row; return this; }
  delete(): this { this.mode = "delete"; return this; }
  eq(col: string, v: unknown): this { this.filters.push({ col, op: "eq", v }); return this; }
  lt(col: string, v: unknown): this { this.filters.push({ col, op: "lt", v }); return this; }
  gt(col: string, v: unknown): this { this.filters.push({ col, op: "gt", v }); return this; }
  gte(col: string, v: unknown): this { this.filters.push({ col, op: "gte", v }); return this; }
  in(col: string, v: unknown[]): this { this.filters.push({ col, op: "in", v }); return this; }
  // .is(col, null): a missing key counts as null, as an absent column value would.
  is(col: string, v: null | boolean): this { this.filters.push({ col, op: "is", v }); return this; }
  ilike(col: string, pattern: string): this { this.filters.push({ col, op: "ilike", v: likeRegex(pattern) }); return this; }
  // .or() (the public-review filter) is not modelled: every row passes. Tests that need it
  // filtered seed only rows that pass.
  or(): this { return this; }
  order(col: string, opts?: { ascending?: boolean }): this { this.orderCol = col; this.asc = opts?.ascending ?? true; return this; }
  limit(n: number): this { this.limitN = n; return this; }
  single(): this { this.one = "single"; return this; }
  maybeSingle(): this { this.one = "maybe"; return this; }

  private match(r: Row): boolean {
    return this.filters.every((f) => {
      // "metadata->>key" reads a key of a jsonb column as text, as Postgres does.
      const path = f.col.split("->>");
      const raw = path.length === 2 ? (r[path[0]] as Row | null | undefined)?.[path[1]] : r[f.col];
      const v = path.length === 2 && raw !== undefined && raw !== null ? String(raw) : raw;
      if (f.op === "eq") return v === f.v;
      if (f.op === "is") return (v ?? null) === f.v;
      if (f.op === "lt") return (v as number | string) < (f.v as number | string);
      if (f.op === "gt") return (v as number | string) > (f.v as number | string);
      if (f.op === "gte") return (v as number | string) >= (f.v as number | string);
      if (f.op === "ilike") return typeof v === "string" && (f.v as RegExp).test(v);
      return (f.v as unknown[]).includes(v);
    });
  }

  private run(): { data: unknown; error: null | { message: string; code?: string }; count?: number } {
    const rows = (this.tables[this.table] ??= []);
    let out: Row[];
    if (this.mode === "insert") {
      const dup = this.unique.some((cols) => rows.some((r) => cols.every((c) => r[c] === (this.payload as Row)[c])));
      if (dup) return { data: null, error: { message: "duplicate key value violates unique constraint", code: "23505" } };
      const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...this.payload };
      rows.push(row);
      out = [row];
    } else if (this.mode === "update") {
      out = rows.filter((r) => this.match(r));
      for (const r of out) Object.assign(r, this.payload);
    } else if (this.mode === "delete") {
      out = rows.filter((r) => this.match(r));
      this.tables[this.table] = rows.filter((r) => !this.match(r));
    } else {
      out = rows.filter((r) => this.match(r));
      if (this.orderCol) {
        const c = this.orderCol;
        out = [...out].sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : 1) * (this.asc ? 1 : -1));
      }
      if (this.limitN !== null) out = out.slice(0, this.limitN);
      if (maxRows !== null) out = out.slice(0, maxRows);
    }
    if (this.one === "single") {
      return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: `expected 1 row, got ${out.length}` } };
    }
    if (this.one === "maybe") return { data: out[0] ?? null, error: null };
    if (this.countMode) return { data: this.countMode === "head" ? null : out, error: null, count: out.length };
    return { data: out, error: null };
  }

  then<A = { data: unknown; error: null | { message: string; code?: string } }, B = never>(
    ok?: ((v: { data: unknown; error: null | { message: string; code?: string } }) => A | PromiseLike<A>) | null,
    fail?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(ok, fail);
  }
}

export function fakeClient(tables: FakeTables, unique: FakeUnique = {}) {
  return {
    from: (table: string) => new FakeQuery(tables, table, unique),
    async rpc(name: string, args: Record<string, unknown>) {
      // The same rules and order as claim_event_ticket in migration 0036, whose own test is
      // supabase/tests/0036_event_tickets.sql.
      if (name === "claim_event_ticket") {
        const answer = (outcome: string, ticket_id: unknown = null) => ({ data: [{ outcome, ticket_id }], error: null });
        const ev = (tables.hearth_events ??= []).find((e) => e.id === args.p_event_id);
        if (!ev) return answer("missing");
        const tickets = (tables.event_tickets ??= []);
        const ids = args.p_holder_ids;
        const known = /^(fid:[1-9][0-9]{0,15}|0x[0-9a-f]{40}|acct:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
        if (!Array.isArray(ids) || ids.length === 0 || !ids.every((i) => typeof i === "string" && known.test(i))) {
          return { data: null, error: { code: "22023", message: "p_holder_ids must hold at least one identity, each a known form" } };
        }
        const mine = tickets.find((t) => t.event_id === ev.id && ids.includes(t.holder_id));
        if (mine) return answer("already", mine.id);
        if (ev.cancelled_at || Date.parse(String(ev.ends_at)) <= Date.now()) return answer("closed");
        if (tickets.filter((t) => t.event_id === ev.id).length >= Number(ev.capacity)) return answer("full");
        const id = crypto.randomUUID();
        tickets.push({ id, event_id: ev.id, holder_id: ids[0], door_name: String(args.p_door_name).trim(), claimed_at: new Date().toISOString(), checked_in_at: null });
        return answer("claimed", id);
      }
      if (name !== "join_waitlist_with_limits") throw new Error(`unsupported fake rpc ${name}`);
      const rows = (tables.waitlist ??= []);
      const now = Date.now();
      const countSince = (seconds: number, ipHash?: string) =>
        rows.filter((row) => {
          const createdAt = Date.parse(String(row.created_at));
          return createdAt >= now - seconds * 1000 && (ipHash === undefined || row.ip_hash === ipHash);
        }).length;
      if (
        countSince(Number(args.p_site_window_seconds)) >= Number(args.p_site_limit) ||
        countSince(Number(args.p_ip_window_seconds), String(args.p_ip_hash)) >= Number(args.p_ip_limit)
      ) return { data: [{ accepted: false }], error: null };
      const email = String(args.p_email).trim().toLowerCase();
      if (!rows.some((row) => row.email === email)) {
        rows.push({
          id: crypto.randomUUID(),
          email,
          ref: args.p_ref,
          interest: args.p_interest,
          ip_hash: args.p_ip_hash,
          created_at: new Date(now).toISOString(),
        });
      }
      return { data: [{ accepted: true }], error: null };
    },
  };
}
