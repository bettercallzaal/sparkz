export const ADMIN_LINKS: ReadonlyArray<{ href: string; label: string; desc: string }> = [
  { href: "/admin/settings", label: "Public settings", desc: "Manage the public TestFlight link." },
  { href: "/admin/pending", label: "Review queue", desc: "Approve or reject self-serve sparks." },
  { href: "/admin/team", label: "Team applications", desc: "Review applications to join the team." },
  { href: "/admin/hearths", label: "All Hearths", desc: "Every Hearth, with its status." },
  { href: "/admin/new", label: "New Hearth", desc: "Open a Hearth as an operator." },
  { href: "/admin/add-repo", label: "Add a repo Hearth", desc: "Open a Hearth for an open-source repo." },
  { href: "/admin/empire", label: "Launch tokenless Empire", desc: "Open the tokenless Empire treasury flow for a Hearth." },
  { href: "/audit", label: "Brand audit", desc: "Run the brand audit gates on a Hearth." },
];
