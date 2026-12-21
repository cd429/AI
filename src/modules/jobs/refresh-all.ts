import { q } from "@/lib/db";
import { env } from "@/lib/env";
import { LIVE_WS } from "@/modules/workspace/constants";
import { runSource, adapterFor, type RunOutcome } from "@/modules/sources/runner";
import { boundedAll, withDeadline } from "@/modules/search/engine";

export interface RefreshResult {
  ranAt: string;
  sources: { sourceId: string; status: RunOutcome["status"]; fetched: number; inserted: number; updated: number; message?: string }[];
}

/**
 * Pull every approved + enabled live source once, now, with bounded concurrency and a per-source deadline.
 * Used by the Data Sources "Run all now" action so status does not depend on a worker or the daily cron.
 */
export async function refreshAllSources(trigger: "manual" | "schedule" = "manual", perSourceMs = 15_000): Promise<RefreshResult> {
  if (!env().EXTERNAL_COLLECTION_ENABLED) return { ranAt: new Date().toISOString(), sources: [] };
  const rows = await q<{ source_id: string }>(`SELECT source_id FROM source_configs WHERE workspace_id = $1 AND enabled AND approved_at IS NOT NULL ORDER BY source_id`, [LIVE_WS]);
  const ids = rows.map((r) => r.source_id).filter((id) => adapterFor(id));
  const outs = await boundedAll(ids.map((id) => () => withDeadline(runSource(id, { trigger }), perSourceMs, id)), 8);
  const result: RefreshResult = {
    ranAt: new Date().toISOString(),
    sources: ids.map((id, i) => ({ sourceId: id, status: outs[i]!.status, fetched: outs[i]!.fetched, inserted: outs[i]!.inserted, updated: outs[i]!.updated, message: outs[i]!.message })),
  };
  for (const s of result.sources) if (!["complete", "partial", "not-modified"].includes(s.status)) console.warn(`collection: ${s.sourceId} ${s.status} ${(s.message ?? "").slice(0, 160)}`);
  await q(
    `INSERT INTO settings (workspace_id, key, value) VALUES ($1,'collection_trigger',$2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [LIVE_WS, JSON.stringify({ at: result.ranAt, via: trigger === "manual" ? "run-all" : "cron", ok: result.sources.filter((s) => ["complete", "partial", "not-modified"].includes(s.status)).length, total: result.sources.length })],
  );
  return result;
}
