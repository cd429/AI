import { requirePerm } from "@/modules/governance/guard";
import { requirePurpose, seesProtected } from "@/modules/governance/service";
import { q, q1, tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { newId, sha256 } from "@/lib/ids";
import { audit } from "@/lib/audit";
import type { RequestContext } from "@/lib/context";
import { env } from "@/lib/env";
import { REGISTRY, sourcesForMode } from "@/modules/sources/registry";
import { enqueue, complete as completeJob, fail as failJob, type Job } from "@/modules/jobs/queue";
import { runSource, type RunOutcome } from "@/modules/sources/runner";
import { SCENARIO } from "../../../db/fixtures/harbor-county";
import { parseQuery, SearchPlan, type SearchMode, type Sort } from "./parse";
import { placeIndex } from "./places";
import type { z } from "zod";

export function clockFor(ctx: Pick<RequestContext, "mode">): Date {
  return ctx.mode === "demo" ? new Date(SCENARIO.now) : new Date();
}

export async function displayTimezone(ctx: Pick<RequestContext, "workspaceId">): Promise<string> {
  const s = await q1<{ value: { timezone?: string } }>(`SELECT value FROM settings WHERE workspace_id=$1 AND key='preferences'`, [ctx.workspaceId]);
  const tz = s?.value?.timezone ?? env().DISPLAY_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

export async function makePlan(
  ctx: RequestContext,
  text: string,
  o: { mode?: z.infer<typeof SearchMode>; sort?: z.infer<typeof Sort>; bbox?: [number, number, number, number] | null; since?: string | null; until?: string | null; sourceTypes?: SearchPlan["sourceTypes"]; excludeUnverified?: boolean } = {},
): Promise<SearchPlan> {
  const tz = await displayTimezone(ctx);
  const plan = parseQuery(text, { now: clockFor(ctx), timezone: tz, places: placeIndex(ctx.mode), mode: o.mode, sort: o.sort, bbox: o.bbox ?? null, maxResults: env().MAX_SEARCH_RESULTS });
  if (o.since !== undefined) plan.since = o.since;
  if (o.until !== undefined) plan.until = o.until;
  if (o.sourceTypes?.length) plan.sourceTypes = Array.from(new Set([...plan.sourceTypes, ...o.sourceTypes]));
  if (o.excludeUnverified) plan.excludeUnverified = true;
  if (plan.mode === "news") plan.sourceTypes = Array.from(new Set([...plan.sourceTypes, "publisher" as const]));
  if (plan.mode === "official") plan.sourceTypes = Array.from(new Set([...plan.sourceTypes, "official" as const]));
  if (plan.mode === "community") plan.sourceTypes = Array.from(new Set([...plan.sourceTypes, "community" as const]));
  return SearchPlan.parse(plan);
}

export interface SourceEligibility {
  sourceId: string;
  name: string;
  tier: string;
  eligible: boolean;
  configured: boolean;
  approved: boolean;
  plannedStatus: string;
  reason: string;
  scope: string;
  rights: string;
  lastSuccessAt: string | null;
  newestUpstreamAt: string | null;
}

/** Which sources a plan will consult and why others will not. Computed from registry + workspace config. */
export async function eligibility(ctx: RequestContext, plan: SearchPlan): Promise<SourceEligibility[]> {
  const cfgs = await q<{ source_id: string; enabled: boolean; approved_at: string | null; simulated_outage: boolean; last_success_at: string | null; newest_upstream_at: string | null; last_status: string }>(
    `SELECT source_id, enabled, approved_at, simulated_outage, last_success_at, newest_upstream_at, last_status FROM source_configs WHERE workspace_id = $1`,
    [ctx.workspaceId],
  );
  const byId = new Map(cfgs.map((c) => [c.source_id, c]));
  const collectionOn = env().EXTERNAL_COLLECTION_ENABLED;
  const out: SourceEligibility[] = [];
  for (const m of REGISTRY) {
    const c = byId.get(m.id);
    const inMode = (m.modes as readonly string[]).includes(ctx.mode);
    const filtered = plan.sourceIds.length > 0 && !plan.sourceIds.includes(m.id);
    const typeMismatch =
      plan.sourceTypes.length > 0 &&
      !plan.sourceTypes.some((t) => (t === "official" ? ["hazard", "weather", "advisory", "health", "cyber", "space-weather", "government", "registry", "court"].includes(m.category) || (m.tier === "fixture" && ["weather", "advisory"].includes(m.category)) : t === "publisher" ? m.category === "news" : t === "community" ? m.category === "community" : t === "reference" ? ["reference", "academic", "directory", "registry"].includes(m.category) : false));
    const rec: SourceEligibility = {
      sourceId: m.id,
      name: m.name,
      tier: m.tier,
      eligible: false,
      configured: m.runnable,
      approved: !!c?.approved_at || m.tier === "fixture",
      plannedStatus: "not searched",
      reason: "",
      scope: `${m.capabilities.keywordSearch === "native" ? "native keyword query" : m.capabilities.keywordSearch === "local-filter" ? "keyword filter over locally stored records" : "no keyword search"}; ${m.capabilities.history}`,
      rights: m.rights.excerpt ? "excerpt + link" : m.rights.cache ? "metadata + link only" : "nothing retained",
      lastSuccessAt: c?.last_success_at ?? null,
      newestUpstreamAt: c?.newest_upstream_at ?? null,
    };
    if (!inMode) {
      rec.reason = ctx.mode === "demo" ? "Training mode searches synthetic fixtures only." : "Training fixture — not part of live research.";
      rec.plannedStatus = "not searched";
    } else if (filtered) {
      rec.reason = "Excluded by source: filter.";
    } else if (typeMismatch) {
      rec.reason = "Excluded by source-type filter.";
    } else if (!m.runnable) {
      rec.plannedStatus = m.reviewState === "unsupported" ? "unsupported" : m.credentialNames.length ? "not configured" : "needs approval";
      rec.reason = m.cannot;
    } else if (m.tier === "fixture") {
      if (m.id === "fx-harbor-radio") {
        rec.plannedStatus = "unavailable";
        rec.reason = "Fixture outage: source unreachable during this scenario.";
      } else if (c?.simulated_outage) {
        rec.eligible = true;
        rec.plannedStatus = "cached";
        rec.reason = "Simulated outage: showing records retrieved before the outage.";
      } else if (!c?.enabled) {
        rec.reason = "Disabled in this workspace.";
        rec.plannedStatus = "disabled";
      } else {
        rec.eligible = true;
        rec.plannedStatus = "local fixture";
        rec.reason = "Synthetic records in the training index.";
      }
    } else if (!c?.approved_at || !c.enabled) {
      rec.plannedStatus = "disabled";
      rec.reason = "Not approved/enabled. Enable it on the Sources page.";
    } else if (!c.last_success_at) {
      rec.eligible = collectionOn;
      rec.plannedStatus = !collectionOn ? "collection off" : m.capabilities.keywordSearch === "native" ? "live query" : "refresh now";
      rec.reason = !collectionOn
        ? "External collection is turned off on this server (EXTERNAL_COLLECTION_ENABLED)."
        : m.capabilities.keywordSearch === "native"
          ? "Queried live for this search."
          : "Never fetched: pulled from the source now, then filtered.";
    } else {
      const ageSec = (Date.now() - new Date(c.last_success_at).getTime()) / 1000;
      if (m.capabilities.keywordSearch === "native" && collectionOn) {
        rec.eligible = true;
        rec.plannedStatus = "live query";
        rec.reason = "Queried live for this search, plus previously stored results.";
      } else if (collectionOn && ageSec > Math.max(m.cadenceSec, 300)) {
        rec.eligible = true;
        rec.plannedStatus = "refresh now";
        rec.reason = `Last pull ${c.last_success_at} is older than its cadence: refreshed now, then filtered.`;
      } else {
        rec.eligible = true;
        rec.plannedStatus = ageSec > m.staleAfterSec ? "stale index" : "local index";
        rec.reason = `Searches records from the last successful pull (${c.last_success_at}).`;
      }
    }
    out.push(rec);
  }
  return out;
}

interface HitRow {
  id: string;
  source_id: string;
  title: string;
  excerpt: string | null;
  source_type: string;
  syndication_group: string | null;
  record_status: string;
  evidence_state: string;
  published_at: string | null;
  occurred_start: string | null;
  location_type: string;
  location_label: string | null;
  lex: number;
  matched_terms: number;
  in_region: boolean | null;
}

export async function runLocalSearch(ctx: Pick<RequestContext, "workspaceId">, plan: SearchPlan, sourceIds: string[]): Promise<{ rows: HitRow[]; why: Map<string, string[]> }> {
  const terms = [...plan.terms, ...plan.anyOf];
  const params: unknown[] = [ctx.workspaceId, terms, plan.phrases, plan.exclude, sourceIds, plan.sourceTypes, plan.excludeUnverified, plan.since, plan.until];
  let regionSql = "NULL::boolean";
  let regionWhere = "";
  if (plan.region?.bbox) {
    params.push(plan.region.bbox, plan.region.label.replace(/\s*\(.*\)\s*/, "").toLowerCase());
    const b = `$${params.length - 1}`;
    const lbl = `$${params.length}`;
    regionSql = `(r.geom IS NOT NULL AND r.geom && ST_MakeEnvelope((${b}::float8[])[1], (${b}::float8[])[2], (${b}::float8[])[3], (${b}::float8[])[4], 4326))
                 OR (r.geom IS NULL AND (position(${lbl} in lower(coalesce(r.location_label,'') || ' ' || r.title || ' ' || coalesce(r.excerpt,''))) > 0
                      OR (position(split_part(${lbl}, ' ', 1) in lower(coalesce(r.location_label,'') || ' ' || r.title || ' ' || coalesce(r.excerpt,''))) > 0)))`;
    regionWhere = `AND (${regionSql})`;
  }
  let bboxWhere = "";
  if (plan.bbox) {
    params.push(plan.bbox);
    const b = `$${params.length}`;
    const [w, , e] = plan.bbox;
    bboxWhere =
      w <= e
        ? `AND r.geom && ST_MakeEnvelope((${b}::float8[])[1], (${b}::float8[])[2], (${b}::float8[])[3], (${b}::float8[])[4], 4326)`
        : // antimeridian-crossing viewport: split into two envelopes
          `AND (r.geom && ST_MakeEnvelope((${b}::float8[])[1], (${b}::float8[])[2], 180, (${b}::float8[])[4], 4326) OR r.geom && ST_MakeEnvelope(-180, (${b}::float8[])[2], (${b}::float8[])[3], (${b}::float8[])[4], 4326))`;
  }
  params.push(Math.min(plan.maxResults, 1000));
  const limit = `$${params.length}`;
  const sql = `
    WITH tq AS (
      SELECT (SELECT string_agg(plainto_tsquery('english', t)::text, ' | ') FROM unnest($2::text[]) t WHERE numnode(plainto_tsquery('english', t)) > 0) AS any_q,
             (SELECT string_agg(phraseto_tsquery('english', p)::text, ' & ') FROM unnest($3::text[]) p WHERE numnode(phraseto_tsquery('english', p)) > 0) AS phrase_q,
             (SELECT string_agg(plainto_tsquery('english', x)::text, ' | ') FROM unnest($4::text[]) x WHERE numnode(plainto_tsquery('english', x)) > 0) AS excl_q
    )
    SELECT r.id, r.source_id, r.title, r.excerpt, r.source_type, r.syndication_group, r.record_status, r.evidence_state,
           r.published_at, r.occurred_start, r.location_type, r.location_label,
           CASE WHEN tq.any_q IS NULL AND tq.phrase_q IS NULL THEN 0
                ELSE ts_rank_cd(r.search_tsv, coalesce(tq.any_q, tq.phrase_q)::tsquery, 32) END AS lex,
           (SELECT count(*) FROM unnest($2::text[]) t WHERE numnode(plainto_tsquery('english', t)) > 0 AND r.search_tsv @@ plainto_tsquery('english', t))::int AS matched_terms,
           ${regionSql} AS in_region
      FROM source_records r, tq
     WHERE r.workspace_id = $1
       AND (tq.any_q IS NULL OR r.search_tsv @@ tq.any_q::tsquery)
       AND (tq.phrase_q IS NULL OR r.search_tsv @@ tq.phrase_q::tsquery)
       AND (tq.excl_q IS NULL OR NOT r.search_tsv @@ tq.excl_q::tsquery)
       AND r.source_id = ANY($5::text[])
       AND (cardinality($6::text[]) = 0 OR r.source_type = ANY($6::text[]))
       AND (NOT $7::boolean OR r.evidence_state NOT IN ('unverified','retracted'))
       AND ($8::timestamptz IS NULL OR coalesce(r.occurred_end, r.occurred_start, r.published_at) >= $8::timestamptz)
       AND ($9::timestamptz IS NULL OR coalesce(r.occurred_start, r.published_at) <= $9::timestamptz)
       ${regionWhere}
       ${bboxWhere}
     ORDER BY r.id
     LIMIT ${limit}`;
  const rows = await q<HitRow>(sql, params);
  const why = new Map<string, string[]>();
  for (const r of rows) {
    const w: string[] = [];
    const hay = `${r.title} ${r.excerpt ?? ""}`.toLowerCase();
    const inTitle = terms.filter((t) => r.title.toLowerCase().includes(t.toLowerCase().slice(0, Math.max(4, t.length - 2))));
    if (plan.phrases.length) w.push(`Exact phrase “${plan.phrases[0]}”`);
    if (inTitle.length) w.push(`Matched ${inTitle.slice(0, 3).map((t) => `“${t}”`).join(", ")} in title`);
    else if (r.matched_terms > 0) w.push(`Matched ${r.matched_terms} term(s) in text`);
    if (r.source_type === "official") w.push("Official notice");
    if (plan.region && r.in_region) w.push(r.location_type === "unlocated" || r.location_type === "mentioned" ? `Mentions ${plan.region.label}` : `Located in ${plan.region.label}`);
    if (plan.since) w.push("Within time window");
    if (!terms.length && !plan.phrases.length && hay) w.push("Matches scope filters");
    why.set(r.id, w);
  }
  return { rows, why };
}

function score(r: HitRow, plan: SearchPlan): number {
  let s = r.lex * 10 + r.matched_terms * 2;
  if (r.source_type === "official") s += plan.sort === "official" ? 50 : 1;
  if (r.record_status === "retracted") s -= 6;
  if (r.record_status === "superseded") s -= 2;
  if (r.evidence_state === "unverified") s -= 1;
  if (plan.region && r.in_region) s += 2;
  const t = r.published_at ? new Date(r.published_at).getTime() : 0;
  if (plan.since && t) {
    const span = new Date(plan.until ?? plan.frozenNow).getTime() - new Date(plan.since).getTime();
    if (span > 0) s += Math.max(0, 1 - (new Date(plan.until ?? plan.frozenNow).getTime() - t) / span);
  }
  return Math.round(s * 1000) / 1000;
}

export async function createRun(ctx: RequestContext, plan: SearchPlan, idempotencyKey?: string) {
  requirePerm(ctx, "search");
  await requirePurpose(ctx, "running a live search");
  if (plan.intent === "restricted") throw new AppError("policy_denied", "This request asks for private-person discovery, tracking or identification, which NEXAVRYN does not do. Try a public-event or official-source search instead.");
  if (plan.intent === "too-broad" || plan.clarification) throw new AppError("validation_failed", plan.clarification ?? "Search scope is too broad.");
  const daily = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM search_runs WHERE workspace_id = $1 AND created_at > now() - interval '1 day'`, [ctx.workspaceId]);
  if ((daily?.n ?? 0) >= env().MAX_DAILY_QUERIES) throw new AppError("rate_limited", "Daily search budget reached (MAX_DAILY_QUERIES).");
  const elig = await eligibility(ctx, plan);
  const planHash = sha256(JSON.stringify({ ...plan, originalText: undefined }));
  if (idempotencyKey) {
    const existing = await q1<{ id: string }>(`SELECT id FROM search_runs WHERE idempotency_key = $1 AND workspace_id = $2`, [`${ctx.workspaceId}:${idempotencyKey}`, ctx.workspaceId]);
    if (existing) return existing.id;
  }
  const runId = newId("srch");
  // Sources whose local index is empty or older than cadence are pulled now (bounded), so the first search works
  // without waiting for a scheduled worker. Failures are recorded per source and never counted as "searched".
  const refreshed = new Map<string, RunOutcome>();
  const toRefresh = elig.filter((e) => e.eligible && e.plannedStatus === "refresh now");
  if (toRefresh.length) {
    const outs = await boundedAll(toRefresh.map((e) => () => withDeadline(runSource(e.sourceId, { trigger: "search" }), 12_000, e.sourceId)), env().MAX_CONNECTOR_CONCURRENCY + 1);
    toRefresh.forEach((e, i) => refreshed.set(e.sourceId, outs[i]!));
    for (const e of toRefresh) {
      const o = refreshed.get(e.sourceId)!;
      const ok = o.status === "complete" || o.status === "partial" || o.status === "not-modified";
      if (!ok && !e.lastSuccessAt) {
        e.eligible = false;
        e.plannedStatus = o.status === "timeout" ? "timeout" : o.status === "rate-limited" ? "rate-limited" : "error";
        e.reason = `Fetch attempted and failed: ${o.message ?? o.errorCode ?? o.status}`;
      } else if (!ok) {
        e.plannedStatus = "stale index";
        e.reason = `Refresh failed (${o.errorCode ?? o.status}); searched records from the last successful pull.`;
      } else {
        e.plannedStatus = "refreshed";
        e.reason = `Pulled now (${o.fetched} items, ${o.inserted} new) and filtered locally.`;
      }
    }
  }
  const localSources = elig.filter((e) => e.eligible).map((e) => e.sourceId);
  const liveQuery = elig.filter((e) => e.eligible && e.plannedStatus === "live query").map((e) => e.sourceId);
  const { rows, why } = await runLocalSearch(ctx, plan, localSources);
  const ranked = rows
    .map((r) => ({ r, s: score(r, plan) }))
    .sort((a, b) => b.s - a.s || (b.r.published_at ?? "").localeCompare(a.r.published_at ?? "") || a.r.id.localeCompare(b.r.id));
  await tx(async (c) => {
    await q(
      `INSERT INTO search_runs (id, workspace_id, idempotency_key, plan, plan_hash, status, snapshot_at, hit_count, purpose, case_ref) VALUES ($1,$2,$3,$4,$5,$6, now(), $7, $8, $9)`,
      [runId, ctx.workspaceId, idempotencyKey ? `${ctx.workspaceId}:${idempotencyKey}` : null, JSON.stringify(plan), planHash, liveQuery.length ? "running" : "complete", ranked.length, ctx.purpose, ctx.caseRef],
      c,
    );
    let rank = 0;
    for (const { r, s } of ranked) {
      await q(`INSERT INTO search_hits (run_id, record_id, rank, score, why, group_key) VALUES ($1,$2,$3,$4,$5,$6)`, [runId, r.id, ++rank, s, JSON.stringify(why.get(r.id) ?? []), r.syndication_group ?? r.id], c);
    }
    const modeIds = new Set(sourcesForMode(ctx.mode).map((m) => m.id));
    for (const e of elig.filter((x) => modeIds.has(x.sourceId))) {
      const returned = ranked.filter((x) => x.r.source_id === e.sourceId).length;
      const groupedCopies = ranked.filter((x) => x.r.source_id === e.sourceId && x.r.syndication_group && ranked.some((y) => y.r.syndication_group === x.r.syndication_group && y.r.id !== x.r.id && (y.r.published_at ?? "") < (x.r.published_at ?? ""))).length;
      const status = !e.eligible ? e.plannedStatus : e.plannedStatus === "live query" ? "querying" : e.plannedStatus === "cached" ? "cached" : e.plannedStatus === "stale index" ? "stale" : "complete";
      const attempted = e.eligible || refreshed.has(e.sourceId);
      await q(
        `INSERT INTO search_source_outcomes (run_id, source_id, status, returned, accepted, excluded, grouped, reason, scope_note, checked_at, newest_upstream_at) VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8, CASE WHEN $9 THEN now() ELSE NULL END, $10)`,
        [runId, e.sourceId, status, returned, returned, groupedCopies, e.reason, e.scope, attempted, refreshed.get(e.sourceId)?.newestUpstreamAt ?? e.newestUpstreamAt],
        c,
      );
    }
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "search.run", targetType: "search_run", targetId: runId, result: `${ranked.length} hits`, mode: ctx.mode }, c);
  });
  for (const sid of liveQuery) {
    await enqueue(ctx.workspaceId, "search-fetch", { runId, sourceId: sid, terms: [...plan.terms, ...plan.phrases].slice(0, 6) }, { idempotencyKey: `search-fetch:${runId}:${sid}`, maxAttempts: 1 });
  }
  return runId;
}

/** Worker completion of a live-query source: ingest, re-run local query for that source, append hits. */
export async function completeLiveSource(runId: string, sourceId: string, outcome: { status: string; message?: string; fetched: number }) {
  const run = await q1<{ workspace_id: string; plan: SearchPlan; status: string }>(`SELECT workspace_id, plan, status FROM search_runs WHERE id = $1`, [runId]);
  if (!run || run.status === "cancelled") return; // late result after cancel: discarded
  const plan = SearchPlan.parse(run.plan);
  const ok = outcome.status === "complete" || outcome.status === "partial" || outcome.status === "not-modified";
  let added = 0;
  if (ok) {
    const { rows, why } = await runLocalSearch({ workspaceId: run.workspace_id }, plan, [sourceId]);
    const maxRank = await q1<{ m: number }>(`SELECT coalesce(max(rank),0)::int AS m FROM search_hits WHERE run_id = $1`, [runId]);
    let rank = maxRank?.m ?? 0;
    for (const r of rows) {
      const res = await q(`INSERT INTO search_hits (run_id, record_id, rank, score, why, group_key) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING record_id`, [runId, r.id, ++rank, score(r, plan), JSON.stringify(why.get(r.id) ?? []), r.syndication_group ?? r.id]);
      added += res.length;
    }
  }
  await q(`UPDATE search_source_outcomes SET status = $3, returned = $4, accepted = $5, reason = coalesce($6, reason), checked_at = now() WHERE run_id = $1 AND source_id = $2`, [runId, sourceId, ok ? "complete" : outcome.status, outcome.fetched, added, outcome.message ?? null]);
  const pending = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM search_source_outcomes WHERE run_id = $1 AND status IN ('querying','queued')`, [runId]);
  if ((pending?.n ?? 0) === 0) {
    const failed = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM search_source_outcomes o WHERE run_id = $1 AND status IN ('error','timeout','rate-limited','denied')`, [runId]);
    await q(`UPDATE search_runs SET status = $2, finished_at = now(), hit_count = (SELECT count(*) FROM search_hits WHERE run_id = $1) WHERE id = $1 AND status = 'running'`, [runId, (failed?.n ?? 0) > 0 ? "partial" : "complete"]);
  }
}

export async function cancelRun(ctx: RequestContext, runId: string) {
  const r = await q(`UPDATE search_runs SET status = 'cancelled', finished_at = now() WHERE id = $1 AND workspace_id = $2 AND status IN ('queued','running') RETURNING id`, [runId, ctx.workspaceId]);
  await q(`UPDATE search_source_outcomes SET status = 'cancelled' WHERE run_id = $1 AND status IN ('querying','queued')`, [runId]);
  await q(`UPDATE jobs SET status='cancelled' WHERE workspace_id = $1 AND type = 'search-fetch' AND payload->>'runId' = $2 AND status IN ('queued','running')`, [ctx.workspaceId, runId]);
  return r.length > 0;
}

export async function getRun(ctx: RequestContext, runId: string) {
  const run = await q1<{ id: string; plan: SearchPlan; status: string; snapshot_at: string; created_at: string; finished_at: string | null; hit_count: number }>(
    `SELECT id, plan, status, snapshot_at, created_at, finished_at, hit_count FROM search_runs WHERE id = $1 AND workspace_id = $2`,
    [runId, ctx.workspaceId],
  );
  if (!run) throw new AppError("not_found", "Search run not found in this workspace.");
  const outcomes = await q<{ source_id: string; status: string; returned: number; accepted: number; excluded: number; grouped: number; reason: string | null; scope_note: string | null; checked_at: string | null; newest_upstream_at: string | null }>(
    `SELECT source_id, status, returned, accepted, excluded, grouped, reason, scope_note, checked_at, newest_upstream_at FROM search_source_outcomes WHERE run_id = $1 ORDER BY source_id`,
    [runId],
  );
  const counts = await q1<{ hits: number; groups: number; located: number; unlocated: number; region_only: number; events: number; official: number; retracted: number }>(
    `SELECT count(*)::int AS hits,
            count(DISTINCT h.group_key)::int AS groups,
            count(*) FILTER (WHERE r.geom IS NOT NULL)::int AS located,
            count(*) FILTER (WHERE r.location_type = 'unlocated')::int AS unlocated,
            count(*) FILTER (WHERE r.geom IS NULL AND r.location_type IN ('admin-area','country','mentioned'))::int AS region_only,
            (SELECT count(DISTINCT ee.event_id) FROM event_evidence ee JOIN search_hits h2 ON h2.record_id = ee.record_id WHERE h2.run_id = $1)::int AS events,
            count(*) FILTER (WHERE r.source_type = 'official')::int AS official,
            count(*) FILTER (WHERE r.record_status = 'retracted')::int AS retracted
       FROM search_hits h JOIN source_records r ON r.id = h.record_id WHERE h.run_id = $1`,
    [runId],
  );
  const names = new Map(REGISTRY.map((m) => [m.id, m]));
  return {
    ...run,
    counts,
    coverage: outcomes.map((o) => ({ ...o, name: names.get(o.source_id)?.name ?? o.source_id, tier: names.get(o.source_id)?.tier ?? "unknown", rights: names.get(o.source_id)?.rights.excerpt ? "excerpt + link" : "metadata + link" })),
    statement: "This search cannot establish absence outside the listed coverage.",
  };
}

export async function getResults(ctx: RequestContext, runId: string, o: { cursor?: number; limit?: number; sort?: z.infer<typeof Sort> }) {
  const exists = await q1(`SELECT 1 FROM search_runs WHERE id = $1 AND workspace_id = $2`, [runId, ctx.workspaceId]);
  if (!exists) throw new AppError("not_found", "Search run not found in this workspace.");
  const limit = Math.min(Math.max(o.limit ?? 50, 1), 100);
  const offset = Math.max(o.cursor ?? 0, 0);
  const order =
    o.sort === "newest" ? "r.published_at DESC NULLS LAST, r.id" : o.sort === "oldest" ? "r.published_at ASC NULLS LAST, r.id" : o.sort === "official" ? "(r.source_type = 'official') DESC, h.rank, r.id" : "h.rank, r.id";
  const rows = await q(
    `SELECT h.rank, h.score, h.why, h.group_key, r.id, r.source_id, r.title, r.excerpt, r.publisher, r.source_type, r.category, r.canonical_url,
            r.published_at, r.occurred_start, r.occurred_end, r.occurred_precision, r.location_type, r.location_label, r.precision_m,
            r.evidence_state, r.record_status, r.syndication_group, r.original_record_id, r.current_version, r.synthetic, r.rights, r.first_retrieved_at, r.protected, r.redacted_fields, r.external_id,
            ST_AsGeoJSON(r.geom)::json AS geometry,
            (SELECT json_agg(json_build_object('eventId', ee.event_id, 'role', ee.role)) FROM event_evidence ee WHERE ee.record_id = r.id) AS events
       FROM search_hits h JOIN source_records r ON r.id = h.record_id
      WHERE h.run_id = $1 AND (NOT r.protected OR $4) ORDER BY ${order} LIMIT $2 OFFSET $3`,
    [runId, limit + 1, offset, seesProtected(ctx)],
  );
  const more = rows.length > limit;
  return { items: rows.slice(0, limit), nextCursor: more ? offset + limit : null };
}

export { sourcesForMode };

/** Run thunks with bounded concurrency, preserving order. */
export async function boundedAll<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const out: T[] = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, tasks.length)) }, async () => {
      while (next < tasks.length) {
        const i = next++;
        out[i] = await tasks[i]!();
      }
    }),
  );
  return out;
}

export async function withDeadline(p: Promise<RunOutcome>, ms: number, sourceId: string): Promise<RunOutcome> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<RunOutcome>((res) => {
    t = setTimeout(() => res({ runId: "", status: "timeout", fetched: 0, inserted: 0, updated: 0, unchanged: 0, quarantined: 0, errorCode: "deadline", message: `${sourceId}: no answer within ${ms} ms` }), ms);
  });
  try {
    return await Promise.race([p.catch((e) => ({ runId: "", status: "error" as const, fetched: 0, inserted: 0, updated: 0, unchanged: 0, quarantined: 0, errorCode: "exception", message: String((e as Error).message).slice(0, 200) })), timeout]);
  } finally {
    clearTimeout(t);
  }
}

/**
 * Execute this run's queued live-query jobs in the current process (used right after the response via `after()`,
 * and again by the status endpoint if a run stalls). Jobs are leased with SKIP LOCKED, so a separate worker and
 * this path never double-run the same job.
 */
export async function driveRun(runId: string, budgetMs = 25_000) {
  const owner = `inline:${process.pid}`;
  const jobs = await q<Job>(
    `UPDATE jobs SET status='running', lease_owner=$2, lease_until=now() + interval '60 seconds', attempts = attempts + 1, updated_at = now()
      WHERE id IN (SELECT id FROM jobs WHERE type = 'search-fetch' AND payload->>'runId' = $1
                     AND ((status = 'queued') OR (status = 'running' AND lease_until < now()))
                   FOR UPDATE SKIP LOCKED)
      RETURNING id, workspace_id, type, payload, attempts, max_attempts`,
    [runId, owner],
  );
  await Promise.all(
    jobs.map(async (job) => {
      const sid = String(job.payload.sourceId);
      const r = await withDeadline(runSource(sid, { trigger: "search", query: { terms: (job.payload.terms as string[]) ?? [] } }), Math.min(budgetMs, 20_000), sid);
      try {
        await completeLiveSource(runId, sid, r);
        await completeJob(job.id, owner, r);
      } catch (e) {
        await failJob(job, owner, (e as Error).message, false);
      }
    }),
  );
  return jobs.length;
}
