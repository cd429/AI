import { z } from "zod";
import { route, body } from "@/lib/api";
import { makePlan, eligibility } from "@/modules/search/engine";
export const dynamic = "force-dynamic";
const B = z.object({
  text: z.string().max(500),
  mode: z.enum(["all", "news", "official", "community", "documents", "reference", "geographic", "archived"]).optional(),
  sort: z.enum(["relevance", "newest", "oldest", "official"]).optional(),
  bbox: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]).nullable().optional(),
  since: z.string().datetime().nullable().optional(),
  until: z.string().datetime().nullable().optional(),
  excludeUnverified: z.boolean().optional(),
});
export const POST = route({ write: true, rate: { key: "plan", limit: 120, windowSec: 60 } }, async ({ req, ctx }) => {
  const b = await body(req, B);
  const plan = await makePlan(ctx, b.text, { mode: b.mode, sort: b.sort, bbox: b.bbox ?? null, ...(b.since !== undefined ? { since: b.since } : {}), ...(b.until !== undefined ? { until: b.until } : {}), excludeUnverified: b.excludeUnverified });
  const sources = await eligibility(ctx, plan);
  return { plan, sources, caps: { maxResults: plan.maxResults, perSourceTimeoutMs: 15000 } };
});
