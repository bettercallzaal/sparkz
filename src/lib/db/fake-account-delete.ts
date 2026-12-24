import { fakeClient, type FakeTables } from "./fake-client";

// The in-memory client plus delete_person_accounts (migration 0028), with the same rows
// going and all in one step. The function's own test is supabase/tests/0028_backer_privacy.sql.
export function fakeClientWithAccountDelete(tables: FakeTables) {
  const base = fakeClient(tables);
  return {
    ...base,
    async rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: null | { message: string; code?: string } }> {
      if (name !== "delete_person_accounts") return base.rpc(name, args);
      const people = args.p_backer_ids as string[];
      const accounts = args.p_account_ids as string[];
      tables.backer_privacy = (tables.backer_privacy ?? []).filter((r) => !people.includes(String(r.backer_id)));
      tables.accounts = (tables.accounts ?? []).filter((r) => !accounts.includes(String(r.id)));
      tables.account_identities = (tables.account_identities ?? []).filter((r) => !accounts.includes(String(r.account_id)));
      return { data: [], error: null };
    },
  };
}
