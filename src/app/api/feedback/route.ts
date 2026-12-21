import { z } from "zod";
import { route, body } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { AppError } from "@/lib/errors";
export const dynamic = "force-dynamic";
const F = z.object({ recordId: z.string().max(80), useful: z.boolean(), savedQueryId: z.string().max(40).optional() });
/** "Useful / not useful" match feedback. It tunes ranking only for this workspace and never changes evidence labels. */
export const POST = route({ write: true }, async ({ req, ctx }) => {
  const b = await body(req, F);
  const ok = await q1(`SELECT 1 FROM source_records WHERE id = $1 AND workspace_id = $2`, [b.recordId, ctx.workspaceId]);
  if (!ok) throw new AppError("not_found", "Record not found.");
  await q(`INSERT INTO match_feedback (workspace_id, saved_query_id, record_id, useful) VALUES ($1,$2,$3,$4) ON CONFLICT (workspace_id, record_id) DO UPDATE SET useful = EXCLUDED.useful, created_at = now()`, [ctx.workspaceId, b.savedQueryId ?? null, b.recordId, b.useful]);
  return { ok: true };
});
