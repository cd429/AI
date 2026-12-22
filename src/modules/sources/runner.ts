import { q, q1, tx } from "@/lib/db";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { audit } from "@/lib/audit";
import { safeFetch, SafeFetchError } from "@/lib/safe-http";
import { groupLiveEvents, refreshLiveEvents, upsertCandidates } from "@/modules/ingest/pipeline";
import { LIVE_ADAPTERS } from "./adapters/live";
import type { AdapterContext, SourceAdapter } from "./types";
import { LIVE_WS } from "@/modules/workspace/constants";

export type RunOutcome = {
  runId: string;
  status: "complete" | "partial" | "error" | "rate-limited" | "denied" | "timeout" | "not-modified";
  fetched: number;
  inserted: number;
  updated: number;
  unchanged: number;
  quarantined: number;
  errorCode?: string;
  message?: string;
  newestUpstreamAt?: string | null;
};

/** Minimum seconds between requests to one provider, from its documented guidance. */
const MIN_INTERVAL_SEC: Record<string, number> = { "gdelt-doc": 6, wikipedia: 1, mastodon: 1, "nvd-cve": 6, "gleif-lei": 1 };

export function adapterFor(id: string): SourceAdapter | undefined {
  return LIVE_ADAPTERS.find((a) => a.manifest.id === id);
}

function ctxFor(query?: AdapterContext["query"]): AdapterContext {
  const e = env();
  return {
    now: new Date(),
    contact: e.SOURCE_HTTP_CONTACT,
    credentials: { FIRMS_MAP_KEY: e.FIRMS_MAP_KEY, YOUTUBE_API_KEY: e.YOUTUBE_API_KEY },
    query,
  };
}

export interface RunOptions {
  trigger: "schedule" | "manual" | "search" | "test";
  query?: AdapterContext["query"];
  /** Test probe: fetch + normalize only, do not persist. */
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
  resolver?: (h: string) => Promise<string[]>;
}

/**
 * Run one live connector end-to-end with policy gates:
 * global kill switch → source enabled + approved → backoff window → safe fetch → normalize → upsert → group.
 */
export async function runSource(sourceId: string, opts: RunOptions): Promise<RunOutcome> {
  const adapter = adapterFor(sourceId);
  const runId = newId("run");
  const blank = { runId, fetched: 0, inserted: 0, updated: 0, unchanged: 0, quarantined: 0 };
  if (!adapter) return { ...blank, status: "denied", errorCode: "no_adapter", message: "No runnable adapter for this source" };
  const e = env();
  if (!e.EXTERNAL_COLLECTION_ENABLED) {
    return { ...blank, status: "denied", errorCode: "collection_disabled", message: "External collection is disabled (EXTERNAL_COLLECTION_ENABLED=false or paused in Settings)" };
  }
  const paused = await q1<{ value: { paused: boolean } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'collection'`, [LIVE_WS]);
  if (paused?.value?.paused) return { ...blank, status: "denied", errorCode: "collection_paused", message: "All external collection is paused in Settings" };
  const cfg = await q1<{ enabled: boolean; approved_at: string | null; etag: string | null; last_modified: string | null; next_eligible_at: string | null; last_attempt_at: string | null }>(
    `SELECT enabled, approved_at, etag, last_modified, next_eligible_at, last_attempt_at FROM source_configs WHERE workspace_id = $1 AND source_id = $2`,
    [LIVE_WS, sourceId],
  );
  if (!cfg || !cfg.approved_at || (!cfg.enabled && opts.trigger !== "test")) {
    return { ...blank, status: "denied", errorCode: "not_enabled", message: "Source is not approved and enabled for this workspace" };
  }
  if (opts.trigger === "schedule" && cfg.next_eligible_at && new Date(cfg.next_eligible_at) > new Date()) {
    return { ...blank, status: "denied", errorCode: "backoff", message: `Next eligible at ${cfg.next_eligible_at}` };
  }
  // Provider-requested spacing between requests (e.g. GDELT asks for at most one request every 5 s).
  const minGap = MIN_INTERVAL_SEC[sourceId];
  if (minGap && cfg.last_attempt_at) {
    const waitMs = minGap * 1000 - (Date.now() - new Date(cfg.last_attempt_at).getTime());
    if (waitMs > 0) {
      if (waitMs > 8000) return { ...blank, status: "rate-limited", errorCode: "local_spacing", message: `Provider asks for ${minGap}s between requests; try again shortly` };
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  const ctx = ctxFor(opts.query);
  let req: ReturnType<SourceAdapter["request"]>;
  try {
    req = adapter.request(ctx);
  } catch (e) {
    return { ...blank, status: "denied", errorCode: "unsupported_query", message: (e as Error).message.slice(0, 200) };
  }
  if (!opts.dryRun) {
    await q(`INSERT INTO connector_runs (id, workspace_id, source_id, trigger, status) VALUES ($1,$2,$3,$4,'running')`, [runId, LIVE_WS, sourceId, opts.trigger]);
    await q(`UPDATE source_configs SET last_attempt_at = now(), updated_at = now() WHERE workspace_id = $1 AND source_id = $2`, [LIVE_WS, sourceId]);
  }
  let outcome: RunOutcome;
  try {
    const res = await safeFetch(req.url, {
      ...req.fetch,
      allowedHosts: adapter.manifest.hosts,
      etag: opts.dryRun || adapter.manifest.capabilities.keywordSearch === "native" ? null : cfg.etag,
      lastModified: opts.dryRun || adapter.manifest.capabilities.keywordSearch === "native" ? null : cfg.last_modified,
      ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
      ...(opts.resolver ? { resolver: opts.resolver } : {}),
    });
    if (res.notModified) {
      outcome = { ...blank, status: "not-modified" };
    } else {
      const norm = adapter.normalize(res.body, ctx);
      if (opts.dryRun) {
        return { ...blank, status: "complete", fetched: norm.candidates.length + norm.quarantined.length, quarantined: norm.quarantined.length, newestUpstreamAt: norm.newestUpstreamAt, message: norm.candidates[0] ? `Sample: ${norm.candidates[0].title.slice(0, 120)}` : "No items in current upstream response" };
      }
      const stats = await tx(async (c) => {
        const s = await upsertCandidates(LIVE_WS, sourceId, norm.candidates, { synthetic: false, rights: adapter.manifest.rights }, c);
        for (const qr of norm.quarantined.slice(0, 50)) {
          await q(`INSERT INTO quarantine (id, workspace_id, source_id, reason, sample) VALUES ($1,$2,$3,$4,$5)`, [newId("qtn"), LIVE_WS, sourceId, qr.reason, qr.sample.replace(/[\u0000-\u001f]/g, " ").slice(0, 300)], c);
        }
        await groupLiveEvents(LIVE_WS, s.ids, c);
        await refreshLiveEvents(LIVE_WS, s.ids, c);
        await q(`UPDATE source_configs SET etag = $3, last_modified = $4 WHERE workspace_id = $1 AND source_id = $2`, [LIVE_WS, sourceId, res.etag, res.lastModified], c);
        return s;
      });
      outcome = {
        ...blank,
        status: norm.quarantined.length && !norm.candidates.length ? "error" : norm.quarantined.length ? "partial" : "complete",
        fetched: norm.candidates.length + norm.quarantined.length,
        inserted: stats.inserted,
        updated: stats.updated,
        unchanged: stats.unchanged,
        quarantined: norm.quarantined.length,
        newestUpstreamAt: norm.newestUpstreamAt,
      };
    }
  } catch (err) {
    if (err instanceof SafeFetchError) {
      const status = err.code === "rate_limited" ? "rate-limited" : err.code === "timeout" ? "timeout" : err.code === "host_not_allowed" || err.code === "redirect_denied" || err.code === "private_address" ? "denied" : "error";
      outcome = { ...blank, status, errorCode: err.code, message: err.message };
      if (err.meta.retryAfterSec !== undefined && !opts.dryRun) {
        await q(`UPDATE source_configs SET next_eligible_at = now() + make_interval(secs => $3) WHERE workspace_id = $1 AND source_id = $2`, [LIVE_WS, sourceId, Math.min(err.meta.retryAfterSec, 86400)]);
      }
    } else {
      outcome = { ...blank, status: "error", errorCode: "normalize_failed", message: (err as Error).message.slice(0, 200) };
    }
    if (opts.dryRun) return outcome;
  }
  const ok = outcome.status === "complete" || outcome.status === "partial" || outcome.status === "not-modified";
  await q(
    `UPDATE connector_runs SET status=$2, finished_at=now(), fetched=$3, inserted=$4, updated=$5, unchanged=$6, quarantined=$7, error_code=$8, error_msg=$9 WHERE id=$1`,
    [runId, outcome.status, outcome.fetched, outcome.inserted, outcome.updated, outcome.unchanged, outcome.quarantined, outcome.errorCode ?? null, outcome.message ?? null],
  );
  await q(
    `UPDATE source_configs SET
       last_status = $3,
       last_success_at = CASE WHEN $4 THEN now() ELSE last_success_at END,
       newest_upstream_at = COALESCE($5::timestamptz, newest_upstream_at),
       last_error_code = CASE WHEN $4 THEN NULL ELSE $6 END,
       last_error_msg = CASE WHEN $4 THEN NULL ELSE $7 END,
       consecutive_failures = CASE WHEN $4 THEN 0 ELSE consecutive_failures + 1 END,
       next_eligible_at = CASE WHEN $4 THEN now() + make_interval(secs => $8)
                               WHEN next_eligible_at > now() THEN next_eligible_at
                               ELSE now() + make_interval(secs => LEAST(3600, 60 * power(2, consecutive_failures)::int)) END,
       item_count = (SELECT count(*) FROM source_records r WHERE r.workspace_id = $1 AND r.source_id = $2),
       updated_at = now()
     WHERE workspace_id = $1 AND source_id = $2`,
    [LIVE_WS, sourceId, ok ? "ok" : outcome.status, ok, outcome.newestUpstreamAt ?? null, outcome.errorCode ?? null, outcome.message ?? null, adapter.manifest.cadenceSec],
  );
  await audit({ workspaceId: LIVE_WS, actor: "worker", action: `source.run.${opts.trigger}`, targetType: "source", targetId: sourceId, result: outcome.status, mode: "public-research" });
  return outcome;
}
