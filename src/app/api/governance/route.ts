import { route, body } from "@/lib/api";
import { getGovernance, setGovernance, Governance, members } from "@/modules/governance/service";
import { ROLE_PERMS } from "@/modules/governance/permissions";
export const dynamic = "force-dynamic";
/** Workspace (tenant) governance settings, the caller's role and permissions, and members. */
export const GET = route({}, async ({ ctx }) => ({
  workspaceId: ctx.workspaceId,
  mode: ctx.mode,
  role: ctx.role,
  permissions: ROLE_PERMS[ctx.role] ?? [],
  rolePermissions: ROLE_PERMS,
  settings: await getGovernance(ctx.workspaceId),
  members: await members(ctx),
}));
export const PUT = route({ write: true, perm: "manage_settings" }, async ({ req, ctx }) => setGovernance(ctx, await body(req, Governance)));
