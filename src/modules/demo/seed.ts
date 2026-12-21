import type { PoolClient } from "pg";
import { q, tx } from "@/lib/db";
import { stableId } from "@/lib/ids";
import { audit } from "@/lib/audit";
import { upsertCandidates } from "@/modules/ingest/pipeline";
import { REGISTRY } from "@/modules/sources/registry";
import { DEMO_USER_ID, DEMO_WS, LIVE_WS, OWNER_ID } from "@/modules/workspace/constants";
import { CLAIMS, EVENTS, LINKS, PLACE_NODES, RECORDS, SCENARIO, TOPICS } from "../../../db/fixtures/harbor-county";

export const recId = (key: string) => {
  const r = RECORDS.find((x) => x.key === key);
  if (!r) throw new Error(`unknown fixture record ${key}`);
  return stableId("rec", DEMO_WS, r.sourceId, r.externalId);
};
export const evtId = (key: string) => stableId("evt", DEMO_WS, SCENARIO.id, key);

/** Base rows required in every install (idempotent). */
export async function ensureBase(c?: PoolClient) {
  const run = async (cl: PoolClient) => {
    await q(`INSERT INTO workspaces (id, name, mode, synthetic) VALUES ($1,'Training workspace (synthetic)','demo',true) ON CONFLICT (id) DO NOTHING`, [DEMO_WS], cl);
    await q(`INSERT INTO workspaces (id, name, mode, synthetic) VALUES ($1,'Personal public research','public-research',false) ON CONFLICT (id) DO NOTHING`, [LIVE_WS], cl);
    await q(`INSERT INTO users (id, display_name, role) VALUES ($1,'Local owner','owner') ON CONFLICT (id) DO NOTHING`, [OWNER_ID], cl);
    await q(`INSERT INTO users (id, display_name, role) VALUES ($1,'Demo evaluator','demo') ON CONFLICT (id) DO NOTHING`, [DEMO_USER_ID], cl);
    await q(`INSERT INTO memberships VALUES ($1,$2,'owner'),($1,$3,'owner'),($4,$2,'demo') ON CONFLICT DO NOTHING`, [OWNER_ID, DEMO_WS, LIVE_WS, DEMO_USER_ID], cl);
    for (const m of REGISTRY) {
      const ws = m.tier === "fixture" ? DEMO_WS : LIVE_WS;
      await q(
        `INSERT INTO source_configs (workspace_id, source_id, enabled, last_status) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [ws, m.id, m.tier === "fixture" && m.id !== "fx-harbor-radio", m.runnable ? "awaiting" : m.reviewState === "unsupported" ? "unsupported" : m.access === "free-key" || m.credentialNames.length ? "not-configured" : "needs-approval"],
        cl,
      );
    }
  };
  return c ? run(c) : tx(run);
}

/**
 * Seed (or re-seed) the synthetic scenario. Scoped strictly to the demo workspace.
 * `reset` deletes demo notebooks/reports/alerts/search runs first. Never touches ws_live.
 */
export async function seedDemo(opts: { reset?: boolean } = {}) {
  return tx(async (c) => {
    await ensureBase(c);
    if (opts.reset) {
      for (const t of ["alerts", "watch_rules", "reports", "notebooks", "search_runs", "saved_queries", "saved_views", "links", "events", "source_records", "quarantine", "connector_runs", "jobs", "match_feedback"]) {
        await q(`DELETE FROM ${t} WHERE workspace_id = $1`, [DEMO_WS], c);
      }
      await q(`DELETE FROM settings WHERE workspace_id = $1 AND key <> 'onboarding'`, [DEMO_WS], c);
      await q(`UPDATE source_configs SET simulated_outage = false, enabled = (source_id <> 'fx-harbor-radio'), last_status='awaiting', last_error_code=NULL, last_error_msg=NULL WHERE workspace_id = $1`, [DEMO_WS], c);
    }
    // Records grouped by source so each source keeps its own rights.
    const bySource = new Map<string, typeof RECORDS>();
    for (const r of RECORDS) bySource.set(r.sourceId, [...(bySource.get(r.sourceId) ?? []), r]);
    const retrievedAt = "2026-12-20T21:50:00.000Z";
    for (const [sourceId, recs] of bySource) {
      const m = REGISTRY.find((x) => x.id === sourceId)!;
      const extra: Record<string, { originalRecordId?: string; recordStatus?: "current" | "superseded" | "retracted"; correctsRecordId?: string }> = {};
      for (const r of recs) {
        extra[r.externalId] = {
          recordStatus: r.recordStatus,
          ...(r.originalKey ? { originalRecordId: recId(r.originalKey) } : {}),
          ...(r.correctsKey ? { correctsRecordId: recId(r.correctsKey) } : {}),
        };
      }
      const cands = recs.map(({ key: _k, sourceId: _s, recordStatus: _rs, correctsKey: _ck, originalKey: _ok, ...cand }) => cand);
      await upsertCandidates(DEMO_WS, sourceId, cands, { synthetic: true, rights: m.rights, retrievedAt, extra }, c);
    }
    // R02 has a second stored version so version history is visible (original text kept).
    for (const e of EVENTS) {
      const id = evtId(e.key);
      await q(
        `INSERT INTO events (id, workspace_id, event_type, title, summary, occurred_start, occurred_end, occurred_precision, location_type, location_label, geom,
                             state, grouping_method, grouping_rationale, synthetic)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $11::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($11),4326) END, $12,'fixture',$13,true)
         ON CONFLICT (id) DO NOTHING`,
        [id, DEMO_WS, e.type, e.title, e.summary, e.occurredStart, e.occurredEnd, e.occurredPrecision, e.locationType, e.locationLabel, e.geometry ? JSON.stringify(e.geometry) : null, e.state, e.groupingRationale],
        c,
      );
      for (const [rk, role, why] of e.evidence) {
        await q(`INSERT INTO event_evidence (event_id, record_id, role, rationale, method) VALUES ($1,$2,$3,$4,'fixture') ON CONFLICT DO NOTHING`, [id, recId(rk), role, why], c);
      }
    }
    for (const cl of CLAIMS) {
      await q(
        `INSERT INTO claims (id, event_id, statement, kind, supports, conflicts, review, status, superseded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [stableId("clm", DEMO_WS, cl.key), evtId(cl.event), cl.statement, cl.kind, cl.supports.map(recId), cl.conflicts.map(recId), cl.review, cl.status, "supersededBy" in cl ? stableId("clm", DEMO_WS, cl.supersededBy) : null],
        c,
      );
    }
    const resolve = (k: string): [string, string] => {
      if (/^R\d+$/.test(k)) return ["record", recId(k)];
      if (/^E\d+$/.test(k)) return ["event", evtId(k)];
      if (k.startsWith("src:")) return ["source", k.slice(4)];
      if (k.startsWith("topic_")) return ["topic", k];
      if (k.startsWith("place_")) return ["place", k];
      throw new Error(`bad link key ${k}`);
    };
    for (const [from, rel, to, ev, why] of LINKS) {
      const [ft, fid] = resolve(from);
      const [tt, tid] = resolve(to);
      await q(
        `INSERT INTO links (id, workspace_id, from_type, from_id, to_type, to_id, rel, evidence_record_id, rationale, method, reviewed) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'fixture',true) ON CONFLICT (id) DO NOTHING`,
        [stableId("lnk", DEMO_WS, from, rel, to), DEMO_WS, ft, fid, tt, tid, rel, recId(ev), why],
        c,
      );
    }
    await q(
      `INSERT INTO settings (workspace_id, key, value) VALUES ($1,'labels',$2) ON CONFLICT (workspace_id, key) DO UPDATE SET value = EXCLUDED.value`,
      [DEMO_WS, JSON.stringify({ topics: TOPICS, places: PLACE_NODES })],
      c,
    );
    // Fixture source health: all fixture sources "current" at scenario retrieval time, radio in outage.
    await q(
      `UPDATE source_configs SET last_attempt_at = $2, last_success_at = CASE WHEN source_id = 'fx-harbor-radio' THEN NULL ELSE $2::timestamptz END,
              last_status = CASE WHEN source_id = 'fx-harbor-radio' THEN 'error' ELSE 'current' END,
              last_error_code = CASE WHEN source_id = 'fx-harbor-radio' THEN 'unavailable' ELSE NULL END,
              last_error_msg = CASE WHEN source_id = 'fx-harbor-radio' THEN 'Fixture outage: newsroom feed unreachable in this scenario' ELSE NULL END,
              item_count = (SELECT count(*) FROM source_records r WHERE r.workspace_id = $1 AND r.source_id = source_configs.source_id),
              newest_upstream_at = (SELECT max(published_at) FROM source_records r WHERE r.workspace_id = $1 AND r.source_id = source_configs.source_id)
        WHERE workspace_id = $1`,
      [DEMO_WS, retrievedAt],
      c,
    );
    await audit({ workspaceId: DEMO_WS, actor: "system", action: opts.reset ? "demo.reset" : "demo.seed", result: "ok", mode: "demo" }, c);
    const counts = await q<{ n: number }>(`SELECT count(*)::int AS n FROM source_records WHERE workspace_id = $1`, [DEMO_WS], c);
    return { records: counts[0]?.n ?? 0 };
  });
}

let seeding: Promise<unknown> | null = null;
/**
 * First-run convenience: if the training workspace has no records (fresh database),
 * seed the fictional scenario once. Never touches the public-research workspace.
 */
let baseChecked: Promise<unknown> | null = null;
/** Once per process: make sure every registry source has a config row (new adapters ship disabled and unapproved). */
export function ensureSourceRows() {
  baseChecked ??= (async () => {
    await ensureBase();
    const runnable = REGISTRY.filter((m) => m.runnable && m.tier !== "fixture").map((m) => m.id);
    await q(`UPDATE source_configs SET last_status = 'awaiting' WHERE workspace_id = $1 AND source_id = ANY($2::text[]) AND last_status IN ('needs-approval','not-configured','unsupported')`, [LIVE_WS, runnable]);
  })().catch((e) => {
    baseChecked = null;
    throw e;
  });
  return baseChecked;
}

export async function ensureDemoSeeded() {
  await ensureSourceRows();
  const r = await q<{ n: number }>(`SELECT count(*)::int AS n FROM source_records WHERE workspace_id = $1`, [DEMO_WS]);
  if ((r[0]?.n ?? 0) > 0) return false;
  seeding ??= seedDemo().finally(() => {
    seeding = null;
  });
  await seeding;
  return true;
}
