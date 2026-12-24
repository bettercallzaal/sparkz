// Which receipts the ZAO MCP may open (v1: an allowlist file in the repo, Zaal's pick; not
// signed approvals). Merging a change to this file is the approval, and git history is the
// record of who approved what. An entry must match on every field, or the record stays
// closed. Real submissions are added only after Zaal clears each one in his own words.
export type Approval = {
  contribution_id: string;
  sha256: string;
  issuer: "sparkz";
  audience: "zao-mcp";
  scope: "read";
  expires_at: string; // ISO time; after it the record is closed again
};

export const ISSUER = "sparkz";
export const AUDIENCE = "zao-mcp";

export const ALLOWLIST: readonly Approval[] = [
  {
    contribution_id: "fixture-zoostr-logo-0",
    sha256: "1861f86b7f500b10f4d944362f1f0090752b56751083b5cbd85623be0b682b6e",
    issuer: "sparkz",
    audience: "zao-mcp",
    scope: "read",
    expires_at: "2027-02-28T23:59:59Z",
  },
  // ORD-1233: the real Zoostr logo record. Convention: the end of the month about three
  // months after approval (fixture: Nov 2026 to 2027-02-28), so Dec 2026 gives 2027-03-31.
  {
    contribution_id: "poidh-base-582-4675-zoostr-logo",
    sha256: "ea9f2c6f9e45cc3af9808b5e97eda7ddfb448aeee589bedb350f9a53635bcdf9",
    issuer: "sparkz",
    audience: "zao-mcp",
    scope: "read",
    expires_at: "2027-03-31T23:59:59Z",
  },
];
