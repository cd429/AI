import { z } from "zod";
import { route, body } from "@/lib/api";
import { setRuleStatus } from "@/modules/alerts/service";
export const dynamic = "force-dynamic";
export const PATCH = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  await setRuleStatus(ctx, params.id, (await body(req, z.object({ status: z.enum(["active", "paused"]) }))).status);
  return { ok: true };
});
export const DELETE = route<{ id: string }>({ write: true }, async ({ ctx, params }) => {
  await setRuleStatus(ctx, params.id, "deleted");
  return { ok: true };
});
