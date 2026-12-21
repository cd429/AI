import { z } from "zod";
import { after } from "next/server";
import { route, body } from "@/lib/api";
import { createRun, driveRun, getRun } from "@/modules/search/engine";
import { SearchPlan } from "@/modules/search/parse";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const B = z.object({ plan: SearchPlan, idempotencyKey: z.string().min(8).max(80) });
export const POST = route({ write: true, rate: { key: "runs", limit: 60, windowSec: 60 } }, async ({ req, ctx }) => {
  const b = await body(req, B, 64_000);
  const id = await createRun(ctx, b.plan, b.idempotencyKey);
  // Live-query sources run right after the response is sent (kept alive by the platform), so results
  // stream in through the status endpoint instead of waiting for a scheduled worker.
  after(async () => {
    try {
      await driveRun(id);
    } catch (e) {
      console.error(`search: inline execution failed for run: ${(e as Error).message.slice(0, 200)}`);
    }
  });
  return getRun(ctx, id);
});
export const GET = route({}, async ({ ctx }) =>
  q(`SELECT id, plan->>'originalText' AS text, status, hit_count, created_at FROM search_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 20`, [ctx.workspaceId]),
);
