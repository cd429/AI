import { z } from "zod";
import { route, body } from "@/lib/api";
import { pinRecords } from "@/modules/boards/service";
export const dynamic = "force-dynamic";
const B = z.object({ recordIds: z.array(z.string().min(3).max(80)).min(1).max(50) });
export const POST = route<{ id: string }>({ write: true, rate: { key: "board-pin", limit: 60, windowSec: 60 } }, async ({ req, ctx, params }) => pinRecords(ctx, params.id, (await body(req, B)).recordIds));
