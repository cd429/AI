import { z } from "zod";
import { route, body } from "@/lib/api";
import { updateEdge } from "@/modules/boards/service";
export const dynamic = "force-dynamic";
const B = z.object({ reviewed: z.boolean().optional(), hidden: z.boolean().optional() });
export const PATCH = route<{ id: string; edgeId: string }>({ write: true }, async ({ req, ctx, params }) => updateEdge(ctx, params.id, params.edgeId, await body(req, B)));
