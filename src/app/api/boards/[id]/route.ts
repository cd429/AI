import { z } from "zod";
import { route, body } from "@/lib/api";
import { deleteBoard, getBoard, updateBoard } from "@/modules/boards/service";
export const dynamic = "force-dynamic";
const coord = z.number().finite().min(-1e6).max(1e6);
const P = z.object({
  title: z.string().min(1).max(200).optional(),
  layout: z.enum(["radial", "source", "chronology", "manual"]).optional(),
  nodes: z.array(z.object({ id: z.string().min(3).max(80), x: coord, y: coord, pinned: z.boolean().optional(), hidden: z.boolean().optional() })).max(300).optional(),
});
export const GET = route<{ id: string }>({}, async ({ ctx, params }) => getBoard(ctx, params.id));
export const PATCH = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => updateBoard(ctx, params.id, await body(req, P, 64_000)));
export const DELETE = route<{ id: string }>({ write: true }, async ({ ctx, params }) => deleteBoard(ctx, params.id));
