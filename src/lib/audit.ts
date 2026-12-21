import { q, type Queryable, pool } from "./db";

export async function audit(
  e: { workspaceId: string | null; actor: string; action: string; targetType?: string; targetId?: string; result: string; mode?: string },
  client: Queryable = pool(),
) {
  await q(
    `INSERT INTO audit_events (workspace_id, actor, action, target_type, target_id, result, mode) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [e.workspaceId, e.actor, e.action, e.targetType ?? null, e.targetId ?? null, e.result.slice(0, 200), e.mode ?? null],
    client,
  );
}
