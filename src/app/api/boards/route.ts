import { z } from "zod";
import { route, body } from "@/lib/api";
import { createBoardFromRun, getBoard, listBoards } from "@/modules/boards/service";
export const dynamic = "force-dynamic";
const B = z.object({ runId: z.string().min(3).max(80).nullable().optional(), title: z.string().min(1).max(200).optional(), recordIds: z.array(z.string().min(3).max(80)).max(50).optional() });
export const GET = route({}, async ({ ctx }) => listBoards(ctx));
export const POST = route({ write: true, rate: { key: "boards", limit: 30, windowSec: 60 } }, async ({ req, ctx }) => {
  const b = await body(req, B);
  const id = await createBoardFromRun(ctx, b.runId ?? null, b.title, b.recordIds);
  return getBoard(ctx, id);
});
