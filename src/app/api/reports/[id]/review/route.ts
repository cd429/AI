import { z } from "zod";
import { route, body } from "@/lib/api";
import { reviewReport } from "@/modules/reports/service";
export const dynamic = "force-dynamic";
const R = z.object({ note: z.string().max(1000).default(""), checklist: z.array(z.boolean()).min(4).max(8) });
export const POST = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  await reviewReport(ctx, params.id, await body(req, R));
  return { ok: true };
});
