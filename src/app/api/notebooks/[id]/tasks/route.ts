import { z } from "zod";
import { route, body } from "@/lib/api";
import { setTask } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
const B = z.object({ taskId: z.string().max(40).optional(), text: z.string().max(500).optional(), status: z.enum(["open", "resolved"]).optional(), resolutionItemId: z.string().max(40).nullable().optional() });
export const POST = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => setTask(ctx, params.id, await body(req, B)));
