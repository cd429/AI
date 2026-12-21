import { z } from "zod";
import { route, body } from "@/lib/api";
import { archiveNotebook, deleteNotebook, getNotebook } from "@/modules/notebooks/service";
export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>({}, async ({ ctx, params }) => getNotebook(ctx, params.id));
export const PATCH = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  const b = await body(req, z.object({ archived: z.boolean() }));
  await archiveNotebook(ctx, params.id, b.archived);
  return { ok: true };
});
export const DELETE = route<{ id: string }>({ write: true }, async ({ req, ctx, params }) => {
  const t = req.headers.get("x-confirm-title") ?? "";
  await deleteNotebook(ctx, params.id, decodeURIComponent(t));
  return { ok: true };
});
