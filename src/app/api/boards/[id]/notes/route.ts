import { z } from "zod";
import { route, body } from "@/lib/api";
import { addNote } from "@/modules/boards/service";
export const dynamic = "force-dynamic";
const B = z.object({ label: z.string().trim().min(1).max(200), body: z.string().max(4000).nullable().optional(), x: z.number().finite().min(-1e6).max(1e6), y: z.number().finite().min(-1e6).max(1e6), attachTo: z.string().max(80).nullable().optional() });
export const POST = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => addNote(ctx, params.id, await body(req, B)));
