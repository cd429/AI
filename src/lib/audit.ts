import { currentFacts } from "./request-store";
import { q, type Queryable, pool } from "./db";

export async function audit(
  e: { workspaceId: string | null; actor: string; action: string; targetType?: string; targetId?: string; result: string; mode?: string },
  client: Queryable = pool(),
) {
  const f = currentFacts();
  await q(
    `INSERT INTO audit_events (workspace_id, actor, action, target_type, target_id, result, mode, role, purpose, case_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [e.workspaceId, e.actor, e.action, e.targetType ?? null, e.targetId ?? null, e.result.slice(0, 200), e.mode ?? null, f?.role ?? null, f?.purpose ?? null, f?.caseRef ?? null],
    client,
  );
}
