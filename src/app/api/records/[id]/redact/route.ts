import { z } from "zod";
import { route, body } from "@/lib/api";
import { redact, REDACTABLE } from "@/modules/governance/service";
export const dynamic = "force-dynamic";
const B = z.object({ field: z.enum(REDACTABLE), reason: z.string().trim().min(3).max(300) });
export const POST = route<{ id: string }>({ write: true, perm: "redact" }, async ({ req, ctx, params }) => {
  const b = await body(req, B);
  return redact(ctx, params.id, b.field, b.reason);
});
