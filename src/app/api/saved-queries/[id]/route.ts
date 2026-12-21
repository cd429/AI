import { route } from "@/lib/api";
import { q } from "@/lib/db";
import { AppError } from "@/lib/errors";
export const dynamic = "force-dynamic";
export const DELETE = route<{ id: string }>({ write: true }, async ({ ctx, params }) => {
  const r = await q(`DELETE FROM saved_queries WHERE id = $1 AND workspace_id = $2 RETURNING id`, [params.id, ctx.workspaceId]);
  if (!r.length) throw new AppError("not_found", "Saved query not found.");
  return { ok: true };
});
