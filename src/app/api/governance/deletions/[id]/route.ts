import { z } from "zod";
import { route, body } from "@/lib/api";
import { decideDeletion } from "@/modules/governance/service";
export const dynamic = "force-dynamic";
const B = z.object({ decision: z.enum(["approve", "reject"]), confirm: z.string().optional() });
export const POST = route<{ id: string }>({ write: true, perm: "approve_delete" }, async ({ req, ctx, params }) => {
  const b = await body(req, B);
  if (b.decision === "approve" && b.confirm !== "DELETE") return Response.json({ error: { code: "validation_failed", message: "Type DELETE to confirm permanent deletion.", retryable: false, requestId: "" } }, { status: 422 });
  return decideDeletion(ctx, params.id, b.decision);
});
