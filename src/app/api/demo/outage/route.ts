import { z } from "zod";
import { route, body } from "@/lib/api";
import { q } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { manifest } from "@/modules/sources/registry";
export const dynamic = "force-dynamic";
const B = z.object({ sourceId: z.string().max(60), outage: z.boolean() });
/** Simulated outages exist only in the synthetic workspace (also enforced by a DB trigger). */
export const POST = route({ write: true }, async ({ req, ctx }) => {
  if (ctx.mode !== "demo") throw new AppError("forbidden", "Simulated outages are only available in Training mode.");
  const b = await body(req, B);
  const m = manifest(b.sourceId);
  if (!m || m.tier !== "fixture") throw new AppError("not_found", "Unknown training source.");
  await q(
    `UPDATE source_configs SET simulated_outage = $3, last_status = CASE WHEN $3 THEN 'error' ELSE 'current' END, last_error_msg = CASE WHEN $3 THEN 'Simulated outage (training control)' ELSE NULL END, updated_at = now() WHERE workspace_id = $1 AND source_id = $2`,
    [ctx.workspaceId, b.sourceId, b.outage],
  );
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "demo.outage", targetType: "source", targetId: b.sourceId, result: String(b.outage), mode: ctx.mode });
  return { ok: true };
});
