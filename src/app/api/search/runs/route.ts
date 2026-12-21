import { z } from "zod";
import { route, body } from "@/lib/api";
import { createRun, getRun } from "@/modules/search/engine";
import { SearchPlan } from "@/modules/search/parse";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
const B = z.object({ plan: SearchPlan, idempotencyKey: z.string().min(8).max(80) });
export const POST = route({ write: true, rate: { key: "runs", limit: 60, windowSec: 60 } }, async ({ req, ctx }) => {
  const b = await body(req, B, 64_000);
  const id = await createRun(ctx, b.plan, b.idempotencyKey);
  return getRun(ctx, id);
});
export const GET = route({}, async ({ ctx }) =>
  q(`SELECT id, plan->>'originalText' AS text, status, hit_count, created_at FROM search_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 20`, [ctx.workspaceId]),
);
