import { z } from "zod";
import { route, searchParams } from "@/lib/api";
import { graph } from "@/modules/events/queries";
export const dynamic = "force-dynamic";
const Q = z.object({ rels: z.string().max(300).optional(), limit: z.coerce.number().int().min(5).max(100).optional() });
export const GET = route({}, async ({ req, ctx }) => {
  const p = searchParams(req, Q);
  return graph(ctx, { rels: p.rels ? p.rels.split(",").slice(0, 12) : [], limitNodes: p.limit ?? 100 });
});
