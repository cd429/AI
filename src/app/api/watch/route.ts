import { z } from "zod";
import { route, body } from "@/lib/api";
import { WatchRule, createRule, listRules } from "@/modules/alerts/service";
export const dynamic = "force-dynamic";
export const GET = route({}, async ({ ctx }) => ({ rules: await listRules(ctx) }));
export const POST = route({ write: true }, async ({ req, ctx }) => {
  const b = await body(req, z.object({ rule: WatchRule, idempotencyKey: z.string().min(8).max(80) }));
  return createRule(ctx, b.rule, b.idempotencyKey);
});
