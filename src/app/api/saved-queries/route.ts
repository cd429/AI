import { z } from "zod";
import { route, body } from "@/lib/api";
import { q } from "@/lib/db";
import { newId } from "@/lib/ids";
import { makePlan } from "@/modules/search/engine";
import { AppError } from "@/lib/errors";
export const dynamic = "force-dynamic";
const S = z.object({ name: z.string().trim().min(1).max(100), query: z.string().trim().min(1).max(300), filters: z.record(z.string(), z.unknown()).optional() });
export const GET = route({}, async ({ ctx }) => ({ savedQueries: await q(`SELECT id, name, query, created_at FROM saved_queries WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100`, [ctx.workspaceId]) }));
export const POST = route({ write: true }, async ({ req, ctx }) => {
  const b = await body(req, S);
  const plan = await makePlan(ctx, b.query, {});
  if (plan.intent === "restricted") throw new AppError("policy_denied", "That query asks for something Meridian does not do.");
  const id = newId("sq");
  await q(`INSERT INTO saved_queries (id, workspace_id, name, query) VALUES ($1,$2,$3,$4)`, [id, ctx.workspaceId, b.name, JSON.stringify({ q: b.query, filters: b.filters ?? {} })]);
  return { id };
});
