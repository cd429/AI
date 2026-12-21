import { z } from "zod";
import { route, body } from "@/lib/api";
import { q } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { manifest } from "@/modules/sources/registry";
export const dynamic = "force-dynamic";
const B = z.object({ enabled: z.boolean().optional(), approve: z.boolean().optional(), rightsAck: z.boolean().optional(), simulatedOutage: z.boolean().optional() });
export const PATCH = route<{ id: string }>({ write: true, perm: "manage_sources" }, async ({ req, ctx, params }) => {
  const m = manifest(params.id);
  if (!m) throw new AppError("not_found", "Unknown source.");
  const b = await body(req, B);
  if (b.simulatedOutage !== undefined) {
    if (ctx.mode !== "demo" || m.tier !== "fixture") throw new AppError("forbidden", "Outage simulation exists only for training fixtures in training mode.");
    await q(`UPDATE source_configs SET simulated_outage = $3, last_status = CASE WHEN $3 THEN 'error' ELSE 'current' END, last_error_msg = CASE WHEN $3 THEN 'Simulated outage (training control)' ELSE NULL END WHERE workspace_id = $1 AND source_id = $2`, [ctx.workspaceId, m.id, b.simulatedOutage]);
  }
  if (b.approve || b.enabled !== undefined) {
    if (m.tier === "fixture") {
      if (b.enabled !== undefined) await q(`UPDATE source_configs SET enabled = $3 WHERE workspace_id = $1 AND source_id = $2`, [ctx.workspaceId, m.id, b.enabled && m.id !== "fx-harbor-radio"]);
    } else {
      if (ctx.mode !== "public-research") throw new AppError("forbidden", "Switch to public research mode to manage live sources.");
      if (!m.runnable) throw new AppError("policy_denied", `This source can't be enabled: ${m.cannot}`);
      if (b.approve) {
        if (!b.rightsAck) throw new AppError("validation_failed", "Review the source's terms and rights, then confirm.");
        await q(`UPDATE source_configs SET approved_at = now(), approved_by = $3, rights_version = $4 WHERE workspace_id = $1 AND source_id = $2`, [ctx.workspaceId, m.id, ctx.actor, m.reviewedAt]);
      }
      if (b.enabled !== undefined) {
        const r = await q(`UPDATE source_configs SET enabled = $3, next_eligible_at = NULL WHERE workspace_id = $1 AND source_id = $2 AND (approved_at IS NOT NULL OR NOT $3) RETURNING source_id`, [ctx.workspaceId, m.id, b.enabled]);
        if (!r.length) throw new AppError("validation_failed", "Approve the source before enabling it.");
      }
    }
  }
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "source.configure", targetType: "source", targetId: m.id, result: JSON.stringify(b).slice(0, 120), mode: ctx.mode });
  return { ok: true };
});
