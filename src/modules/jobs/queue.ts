import { q, q1 } from "@/lib/db";
import { newId } from "@/lib/ids";

export interface Job {
  id: string;
  workspace_id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

export async function enqueue(workspaceId: string, type: string, payload: Record<string, unknown>, opts: { idempotencyKey?: string; runAfter?: Date; maxAttempts?: number } = {}) {
  const id = newId("job");
  const row = await q1<{ id: string }>(
    `INSERT INTO jobs (id, workspace_id, type, payload, status, idempotency_key, run_after, max_attempts)
     VALUES ($1,$2,$3,$4,'queued',$5,$6,$7)
     ON CONFLICT (idempotency_key) DO UPDATE SET updated_at = jobs.updated_at
     RETURNING id`,
    [id, workspaceId, type, JSON.stringify(payload), opts.idempotencyKey ?? null, (opts.runAfter ?? new Date()).toISOString(), opts.maxAttempts ?? 3],
  );
  return row!.id;
}

/** Claim one ready job with a lease (SKIP LOCKED makes concurrent workers safe). Expired leases are reclaimable. */
export async function claim(owner: string, leaseSec = 60): Promise<Job | null> {
  return q1<Job>(
    `UPDATE jobs SET status = 'running', lease_owner = $1, lease_until = now() + make_interval(secs => $2), attempts = attempts + 1, updated_at = now()
      WHERE id = (
        SELECT id FROM jobs
         WHERE (status = 'queued' AND run_after <= now()) OR (status = 'running' AND lease_until < now())
         ORDER BY run_after
         FOR UPDATE SKIP LOCKED
         LIMIT 1)
      RETURNING id, workspace_id, type, payload, attempts, max_attempts`,
    [owner, leaseSec],
  );
}

export async function complete(id: string, owner: string, result: unknown) {
  await q(`UPDATE jobs SET status='done', result=$3, lease_owner=NULL, lease_until=NULL, updated_at=now() WHERE id=$1 AND lease_owner=$2`, [id, owner, JSON.stringify(result ?? null)]);
}

export async function fail(job: Job, owner: string, error: string, retryable: boolean) {
  const dead = !retryable || job.attempts >= job.max_attempts;
  const delay = Math.min(600, 5 * 2 ** job.attempts) + Math.floor(Math.random() * 5);
  await q(
    `UPDATE jobs SET status = $3, error = $4, lease_owner = NULL, lease_until = NULL, run_after = now() + make_interval(secs => $5), updated_at = now() WHERE id = $1 AND lease_owner = $2`,
    [job.id, owner, dead ? "dead" : "queued", error.slice(0, 300), delay],
  );
}

export async function cancelJobs(workspaceId: string, type?: string) {
  await q(`UPDATE jobs SET status='cancelled', updated_at=now() WHERE workspace_id=$1 AND status IN ('queued','running') AND ($2::text IS NULL OR type = $2)`, [workspaceId, type ?? null]);
}
