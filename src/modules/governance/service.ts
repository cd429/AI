import { z } from "zod";
import { q, q1, tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { newId } from "@/lib/ids";
import type { RequestContext } from "@/lib/context";
import { can } from "./permissions";

export const Governance = z.object({
  requirePurpose: z.boolean(),
  retention: z.object({
    searchRunsDays: z.number().int().min(1).max(3650),
    connectorRunsDays: z.number().int().min(1).max(3650),
    /** 0 = keep. Live records not on a board, notebook or report and older than this are removed. */
    unreferencedRecordsDays: z.number().int().min(0).max(3650),
    /** Audit entries are kept at least one year. */
    auditDays: z.number().int().min(365).max(3650),
  }),
});
export type Governance = z.infer<typeof Governance>;

export const DEFAULT_GOVERNANCE: Governance = {
  requirePurpose: true,
  retention: { searchRunsDays: 180, connectorRunsDays: 30, unreferencedRecordsDays: 0, auditDays: 730 },
};

export async function getGovernance(workspaceId: string): Promise<Governance> {
  const r = await q1<{ value: unknown }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'governance'`, [workspaceId]);
  const p = Governance.safeParse(r?.value);
  return p.success ? p.data : DEFAULT_GOVERNANCE;
}

export async function setGovernance(ctx: RequestContext, g: Governance) {
  await q(
    `INSERT INTO settings (workspace_id, key, value) VALUES ($1,'governance',$2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [ctx.workspaceId, JSON.stringify(g)],
  );
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "governance.update", result: `requirePurpose=${g.requirePurpose}; retention=${JSON.stringify(g.retention)}`, mode: ctx.mode });
  return g;
}

/** Live (non-training) searches and lookups need a documented purpose when the workspace requires it. */
export async function requirePurpose(ctx: RequestContext, action: string) {
  if (ctx.synthetic) return;
  const g = await getGovernance(ctx.workspaceId);
  if (g.requirePurpose && !ctx.purpose) {
    throw new AppError("policy_denied", `Document an investigative purpose before ${action}. Set it in the purpose bar (e.g. “PURPOSE vendor due diligence for contract review”).`, { fields: { purpose: "required" } });
  }
}

/** SQL fragment parameter: whether protected records are visible to this caller. */
export const seesProtected = (ctx: RequestContext) => can(ctx.role, "view_protected");

async function recordIn(ctx: RequestContext, id: string) {
  const r = await q1<{ id: string; title: string; protected: boolean }>(`SELECT id, title, protected FROM source_records WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  if (!r) throw new AppError("not_found", "Record not found in this workspace.");
  return r;
}

export async function setProtected(ctx: RequestContext, id: string, on: boolean, reason: string | null) {
  await recordIn(ctx, id);
  if (on && (!reason || reason.trim().length < 3)) throw new AppError("validation_failed", "A reason is required to protect a record.", { fields: { reason: "required" } });
  await q(`UPDATE source_records SET protected = $3, protected_reason = $4 WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId, on, on ? reason!.trim().slice(0, 300) : null]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: on ? "record.protect" : "record.unprotect", targetType: "record", targetId: id, result: on ? reason!.slice(0, 150) : "cleared", mode: ctx.mode });
  return { id, protected: on };
}

export const REDACTABLE = ["title", "excerpt", "location_label", "canonical_url", "publisher"] as const;
export type RedactField = (typeof REDACTABLE)[number];

/** Irreversible redaction: the stored value is overwritten (current row and all saved versions). */
export async function redact(ctx: RequestContext, id: string, field: RedactField, reason: string) {
  await recordIn(ctx, id);
  const value = field === "canonical_url" ? null : "[REDACTED]";
  await tx(async (c) => {
    await q(
      `UPDATE source_records SET ${field} = $3, redacted_fields = (SELECT array_agg(DISTINCT f) FROM unnest(redacted_fields || ARRAY[$4::text]) f) WHERE id = $1 AND workspace_id = $2`,
      [id, ctx.workspaceId, value, field],
      c,
    );
    if (field === "title" || field === "excerpt") {
      await q(`UPDATE source_versions SET ${field} = $2 WHERE record_id = $1`, [id, "[REDACTED]"], c);
    }
    await q(`INSERT INTO record_redactions (id, workspace_id, record_id, field, reason, created_by) VALUES ($1,$2,$3,$4,$5,$6)`, [newId("red"), ctx.workspaceId, id, field, reason.trim().slice(0, 300), ctx.actor], c);
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "record.redact", targetType: "record", targetId: id, result: `${field}: ${reason.slice(0, 120)}`, mode: ctx.mode }, c);
  });
  return { id, field, redacted: true };
}

// ---------- deletion workflow ----------
export async function requestDeletion(ctx: RequestContext, targetType: "record" | "search_run" | "board", targetId: string, reason: string) {
  const label =
    targetType === "record"
      ? (await recordIn(ctx, targetId)).title
      : targetType === "board"
        ? (await q1<{ title: string }>(`SELECT title FROM boards WHERE id = $1 AND workspace_id = $2`, [targetId, ctx.workspaceId]))?.title
        : (await q1<{ t: string }>(`SELECT plan->>'originalText' AS t FROM search_runs WHERE id = $1 AND workspace_id = $2`, [targetId, ctx.workspaceId]))?.t;
  if (label === undefined) throw new AppError("not_found", "Target not found in this workspace.");
  const dup = await q1<{ id: string }>(`SELECT id FROM deletion_requests WHERE workspace_id = $1 AND target_type = $2 AND target_id = $3 AND status = 'pending'`, [ctx.workspaceId, targetType, targetId]);
  if (dup) return { id: dup.id, status: "pending", duplicate: true };
  const id = newId("del");
  await q(`INSERT INTO deletion_requests (id, workspace_id, target_type, target_id, target_label, reason, requested_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, ctx.workspaceId, targetType, targetId, (label ?? "").slice(0, 300), reason.trim().slice(0, 300), ctx.actor]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "deletion.request", targetType, targetId, result: reason.slice(0, 150), mode: ctx.mode });
  return { id, status: "pending" };
}

export async function listDeletions(ctx: RequestContext) {
  return q(`SELECT * FROM deletion_requests WHERE workspace_id = $1 ORDER BY (status = 'pending') DESC, requested_at DESC LIMIT 200`, [ctx.workspaceId]);
}

/** Approve executes the hard delete in one transaction; reject closes the request. Both are audited. */
export async function decideDeletion(ctx: RequestContext, id: string, decision: "approve" | "reject") {
  const r = await q1<{ id: string; target_type: string; target_id: string; status: string }>(`SELECT id, target_type, target_id, status FROM deletion_requests WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  if (!r) throw new AppError("not_found", "Deletion request not found.");
  if (r.status !== "pending") throw new AppError("conflict", `Request is already ${r.status}.`);
  if (decision === "reject") {
    await q(`UPDATE deletion_requests SET status = 'rejected', decided_by = $2, decided_at = now() WHERE id = $1`, [id, ctx.actor]);
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "deletion.reject", targetType: r.target_type, targetId: r.target_id, result: "rejected", mode: ctx.mode });
    return { id, status: "rejected" };
  }
  const result = await tx(async (c) => {
    let n = 0;
    if (r.target_type === "record") {
      await q(`DELETE FROM board_nodes WHERE kind = 'record' AND ref_id = $1 AND board_id IN (SELECT id FROM boards WHERE workspace_id = $2)`, [r.target_id, ctx.workspaceId], c);
      await q(`DELETE FROM notebook_items WHERE record_id = $1 AND attachment_id IS NULL`, [r.target_id], c);
      await q(`DELETE FROM search_hits WHERE record_id = $1`, [r.target_id], c);
      await q(`DELETE FROM event_evidence WHERE record_id = $1`, [r.target_id], c);
      await q(`DELETE FROM source_versions WHERE record_id = $1`, [r.target_id], c);
      n = (await q(`DELETE FROM source_records WHERE id = $1 AND workspace_id = $2 RETURNING id`, [r.target_id, ctx.workspaceId], c)).length;
    } else if (r.target_type === "search_run") {
      n = (await q(`DELETE FROM search_runs WHERE id = $1 AND workspace_id = $2 RETURNING id`, [r.target_id, ctx.workspaceId], c)).length;
    } else {
      n = (await q(`DELETE FROM boards WHERE id = $1 AND workspace_id = $2 RETURNING id`, [r.target_id, ctx.workspaceId], c)).length;
    }
    await q(`UPDATE deletion_requests SET status = 'executed', decided_by = $2, decided_at = now(), executed_at = now(), result = $3 WHERE id = $1`, [id, ctx.actor, n ? "deleted" : "already gone"], c);
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "deletion.execute", targetType: r.target_type, targetId: r.target_id, result: n ? "deleted" : "already gone", mode: ctx.mode }, c);
    return n;
  });
  return { id, status: "executed", deleted: result };
}

/** Apply the workspace retention policy now. Returns counts; audited. */
export async function applyRetention(ctx: RequestContext) {
  const g = await getGovernance(ctx.workspaceId);
  const out = await tx(async (c) => {
    const runs = await q(`DELETE FROM search_runs WHERE workspace_id = $1 AND created_at < now() - make_interval(days => $2) AND id NOT IN (SELECT run_id FROM boards WHERE run_id IS NOT NULL) RETURNING id`, [ctx.workspaceId, g.retention.searchRunsDays], c);
    const cruns = await q(`DELETE FROM connector_runs WHERE workspace_id = $1 AND started_at < now() - make_interval(days => $2) RETURNING id`, [ctx.workspaceId, g.retention.connectorRunsDays], c);
    const audits = await q(`DELETE FROM audit_events WHERE workspace_id = $1 AND created_at < now() - make_interval(days => $2) RETURNING id`, [ctx.workspaceId, g.retention.auditDays], c);
    let records = 0;
    if (g.retention.unreferencedRecordsDays > 0 && !ctx.synthetic) {
      const rr = await q(
        `DELETE FROM source_records r WHERE r.workspace_id = $1 AND r.first_retrieved_at < now() - make_interval(days => $2)
            AND NOT r.protected
            AND NOT EXISTS (SELECT 1 FROM board_nodes b WHERE b.ref_id = r.id)
            AND NOT EXISTS (SELECT 1 FROM notebook_items n WHERE n.record_id = r.id)
            AND NOT EXISTS (SELECT 1 FROM search_hits h WHERE h.record_id = r.id)
          RETURNING r.id`,
        [ctx.workspaceId, g.retention.unreferencedRecordsDays],
        c,
      );
      records = rr.length;
    }
    return { searchRuns: runs.length, connectorRuns: cruns.length, auditEvents: audits.length, records };
  });
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "retention.apply", result: JSON.stringify(out), mode: ctx.mode });
  return { policy: g.retention, removed: out };
}

export async function auditLog(ctx: RequestContext, o: { action?: string; limit?: number; before?: number }) {
  return q(
    `SELECT id, created_at, actor, role, action, target_type, target_id, result, purpose, case_ref, mode FROM audit_events
      WHERE workspace_id = $1 AND ($2::text IS NULL OR action LIKE $2 || '%') AND ($4::bigint IS NULL OR id < $4)
      ORDER BY id DESC LIMIT $3`,
    [ctx.workspaceId, o.action ?? null, Math.min(Math.max(o.limit ?? 100, 1), 500), o.before ?? null],
  );
}

export async function members(ctx: RequestContext) {
  return q(`SELECT m.user_id, u.display_name, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY m.role, u.display_name`, [ctx.workspaceId]);
}
