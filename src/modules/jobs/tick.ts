import { hostname } from "node:os";
import { q } from "@/lib/db";
import { env } from "@/lib/env";
import { claim, complete, enqueue, fail } from "./queue";
import { runSource } from "@/modules/sources/runner";
import { completeLiveSource } from "@/modules/search/engine";
import { evaluateRules } from "@/modules/alerts/service";
import { LIVE_WS, DEMO_WS } from "@/modules/workspace/constants";
import type { RequestContext } from "@/lib/context";

const OWNER = `${hostname()}:${process.pid}`;

/** Schedule poll jobs for approved+enabled live sources whose cadence elapsed (idempotent per time slot). */
export async function schedule() {
  if (!env().EXTERNAL_COLLECTION_ENABLED) return 0;
  const due = await q<{ source_id: string }>(
    `SELECT source_id FROM source_configs WHERE workspace_id = $1 AND enabled AND approved_at IS NOT NULL AND (next_eligible_at IS NULL OR next_eligible_at <= now())`,
    [LIVE_WS],
  );
  for (const d of due) {
    const slot = Math.floor(Date.now() / 60000);
    await enqueue(LIVE_WS, "poll-source", { sourceId: d.source_id }, { idempotencyKey: `poll:${d.source_id}:${slot}` });
  }
  return due.length;
}

/** Process up to `max` jobs within `budgetMs`. Used by the long-running worker and by the hosted cron endpoint. */
export async function tick(max = 5, budgetMs = 50_000) {
  const started = Date.now();
  await schedule();
  let processed = 0;
  while (processed < max && Date.now() - started < budgetMs) {
    const job = await claim(OWNER, 90);
    if (!job) break;
    processed++;
    try {
      if (job.type === "poll-source") {
        const r = await runSource(String(job.payload.sourceId), { trigger: "schedule" });
        await complete(job.id, OWNER, r);
      } else if (job.type === "search-fetch") {
        const r = await runSource(String(job.payload.sourceId), { trigger: "search", query: { terms: (job.payload.terms as string[]) ?? [] } });
        await completeLiveSource(String(job.payload.runId), String(job.payload.sourceId), r);
        await complete(job.id, OWNER, r);
      } else if (job.type === "evaluate-watches") {
        const mode = job.workspace_id === DEMO_WS ? "demo" : "public-research";
        const ctx: RequestContext = { mode, workspaceId: job.workspace_id, synthetic: mode === "demo", actor: "worker", authenticated: true, csrfToken: null, role: "owner", purpose: "Scheduled watch rule evaluation", caseRef: null };
        await complete(job.id, OWNER, await evaluateRules(ctx, env().DISPLAY_TIMEZONE));
      } else {
        await fail(job, OWNER, `unknown job type ${job.type}`, false);
      }
    } catch (e) {
      await fail(job, OWNER, (e as Error).message, true);
    }
  }
  // Retention: purge finished jobs and old runs; never touches notebooks/reports.
  await q(`DELETE FROM jobs WHERE status IN ('done','cancelled','dead') AND updated_at < now() - interval '7 days'`);
  await q(`DELETE FROM connector_runs WHERE started_at < now() - make_interval(days => $1)`, [env().RETENTION_DAYS]);
  await q(`DELETE FROM search_runs WHERE created_at < now() - make_interval(days => $1) AND workspace_id = $2`, [env().RETENTION_DAYS, LIVE_WS]);
  await q(
    `DELETE FROM source_records r WHERE r.workspace_id = $1 AND r.last_seen_at < now() - make_interval(days => $2)
       AND NOT EXISTS (SELECT 1 FROM notebook_items i WHERE i.record_id = r.id)`,
    [LIVE_WS, env().RETENTION_DAYS],
  );
  await q(`DELETE FROM events e WHERE e.workspace_id = $1 AND NOT EXISTS (SELECT 1 FROM event_evidence ee WHERE ee.event_id = e.id)`, [LIVE_WS]);
  await q(`INSERT INTO settings (workspace_id, key, value) VALUES ($1,'worker_heartbeat',$2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [LIVE_WS, JSON.stringify({ at: new Date().toISOString(), owner: OWNER, processed })]);
  return { processed };
}
