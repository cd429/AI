import { AppError } from "@/lib/errors";
import type { RequestContext } from "@/lib/context";
import { can, type Perm } from "./permissions";

export function requirePerm(ctx: Pick<RequestContext, "role">, perm: Perm) {
  if (!can(ctx.role, perm)) throw new AppError("forbidden", `Your role (${ctx.role}) does not have the “${perm.replace(/_/g, " ")}” permission in this workspace.`);
}
