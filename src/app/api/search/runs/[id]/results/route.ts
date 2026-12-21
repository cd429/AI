import { z } from "zod";
import { route, searchParams } from "@/lib/api";
import { getResults } from "@/modules/search/engine";
export const dynamic = "force-dynamic";
const Q = z.object({ cursor: z.coerce.number().int().min(0).max(100000).optional(), limit: z.coerce.number().int().min(1).max(100).optional(), sort: z.enum(["relevance", "newest", "oldest", "official"]).optional() });
export const GET = route<{ id: string }>({}, async ({ req, ctx, params }) => getResults(ctx, params.id, searchParams(req, Q)));
