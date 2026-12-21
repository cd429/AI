/** Role-based permissions. Pure and client-safe; the server enforces with requirePerm(). */
export const ROLES = ["owner", "admin", "investigator", "analyst", "auditor", "viewer", "demo"] as const;
export type Role = (typeof ROLES)[number];

export const PERMS = [
  "search",
  "lookup",
  "view_protected",
  "protect",
  "redact",
  "request_delete",
  "approve_delete",
  "manage_sources",
  "manage_settings",
  "view_audit",
  "export",
] as const;
export type Perm = (typeof PERMS)[number];

const ALL = [...PERMS];
export const ROLE_PERMS: Record<Role, readonly Perm[]> = {
  owner: ALL,
  admin: ALL,
  investigator: ["search", "lookup", "view_protected", "protect", "redact", "request_delete", "export"],
  analyst: ["search", "lookup", "request_delete", "export"],
  auditor: ["view_audit"],
  viewer: ["search", "lookup"],
  demo: ["search", "lookup", "export"],
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Administrator",
  investigator: "Investigator",
  analyst: "Analyst",
  auditor: "Auditor",
  viewer: "Viewer",
  demo: "Training evaluator",
};

export const PERM_LABEL: Record<Perm, string> = {
  search: "Run searches",
  lookup: "Identifier lookups",
  view_protected: "View protected records",
  protect: "Mark records protected",
  redact: "Redact record fields",
  request_delete: "Request deletion",
  approve_delete: "Approve / execute deletion",
  manage_sources: "Manage data sources",
  manage_settings: "Governance settings",
  view_audit: "View audit log",
  export: "Export / briefings",
};

export function can(role: Role | string | null | undefined, perm: Perm): boolean {
  return !!role && (ROLE_PERMS[role as Role] ?? []).includes(perm);
}
