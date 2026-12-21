import { z } from "zod";
import { route, body } from "@/lib/api";
import { addRecords, removeItem } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => addRecords(ctx, params.id, (await body(req, z.object({ recordIds: z.array(z.string().max(40)).min(1).max(50) }))).recordIds));
export const DELETE = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  await removeItem(ctx, params.id, req.nextUrl.searchParams.get("itemId") ?? "");
  return { ok: true };
});
