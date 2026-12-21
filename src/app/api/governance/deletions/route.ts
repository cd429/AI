import { z } from "zod";
import { route, body, requirePerm } from "@/lib/api";
import { listDeletions, requestDeletion } from "@/modules/governance/service";
import { can } from "@/modules/governance/permissions";
import { AppError } from "@/lib/errors";
export const dynamic = "force-dynamic";
const B = z.object({ targetType: z.enum(["record", "search_run", "board"]), targetId: z.string().min(3).max(80), reason: z.string().trim().min(3).max(300) });
export const GET = route({}, async ({ ctx }) => {
  if (!can(ctx.role, "request_delete") && !can(ctx.role, "approve_delete")) throw new AppError("forbidden", "Your role cannot view deletion requests.");
  return listDeletions(ctx);
});
export const POST = route({ write: true }, async ({ req, ctx }) => {
  requirePerm(ctx, "request_delete");
  const b = await body(req, B);
  return requestDeletion(ctx, b.targetType, b.targetId, b.reason);
});
