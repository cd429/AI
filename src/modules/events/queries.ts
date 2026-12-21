import { seesProtected } from "@/modules/governance/service";
import { q, q1 } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { RequestContext } from "@/lib/context";
import { REGISTRY } from "@/modules/sources/registry";

export interface EventFilter {
  since?: string | null;
  until?: string | null;
  bbox?: [number, number, number, number] | null;
  categories?: string[];
  states?: string[];
  officialOnly?: boolean;
  hideUnverified?: boolean;
  located?: boolean;
  text?: string | null;
  runId?: string | null; // restrict to events touched by a search snapshot
  limit?: number;
  cursor?: number;
  timeBasis?: "occurred" | "published";
}

function filterSql(ctx: RequestContext, f: EventFilter, params: unknown[]): string {
  params.push(ctx.workspaceId);
  const where = [`e.workspace_id = $${params.length}`];
  const timeExpr = f.timeBasis === "published" ? "(SELECT min(r.published_at) FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id WHERE ee.event_id = e.id)" : "e.occurred_start";
  if (f.since) {
    params.push(f.since);
    where.push(`coalesce(e.occurred_end, ${timeExpr}) >= $${params.length}::timestamptz`);
  }
  if (f.until) {
    params.push(f.until);
    where.push(`${timeExpr} <= $${params.length}::timestamptz`);
  }
  if (f.bbox) {
    params.push(f.bbox);
    const b = `$${params.length}`;
    const [w, , e] = f.bbox;
    where.push(
      w <= e
        ? `e.geom && ST_MakeEnvelope((${b}::float8[])[1], (${b}::float8[])[2], (${b}::float8[])[3], (${b}::float8[])[4], 4326)`
        : `(e.geom && ST_MakeEnvelope((${b}::float8[])[1], (${b}::float8[])[2], 180, (${b}::float8[])[4], 4326) OR e.geom && ST_MakeEnvelope(-180, (${b}::float8[])[2], (${b}::float8[])[3], (${b}::float8[])[4], 4326))`,
    );
  }
  if (f.categories?.length) {
    params.push(f.categories);
    where.push(`e.event_type = ANY($${params.length}::text[])`);
  }
  if (f.states?.length) {
    params.push(f.states);
    where.push(`e.state = ANY($${params.length}::text[])`);
  }
  if (f.officialOnly) where.push(`EXISTS (SELECT 1 FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id WHERE ee.event_id = e.id AND r.source_type = 'official' AND ee.role IN ('supports','corrects'))`);
  if (f.hideUnverified) where.push(`e.state <> 'unverified'`);
  if (f.located) where.push(`e.geom IS NOT NULL`);
  if (f.text) {
    params.push(f.text.slice(0, 200));
    where.push(`(e.title ILIKE '%' || replace(replace(replace($${params.length}, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%')`);
  }
  if (f.runId) {
    params.push(f.runId);
    where.push(`EXISTS (SELECT 1 FROM event_evidence ee JOIN search_hits h ON h.record_id = ee.record_id WHERE ee.event_id = e.id AND h.run_id = $${params.length})`);
  }
  return where.join(" AND ");
}

export async function listEvents(ctx: RequestContext, f: EventFilter) {
  const params: unknown[] = [];
  const where = filterSql(ctx, f, params);
  const limit = Math.min(f.limit ?? 100, 500);
  params.push(limit + 1, Math.max(f.cursor ?? 0, 0));
  const rows = await q(
    `SELECT e.id, e.event_type, e.title, e.summary, e.occurred_start, e.occurred_end, e.occurred_precision, e.location_type, e.location_label,
            e.state, e.severity, e.severity_basis, e.synthetic, e.updated_at,
            ST_AsGeoJSON(e.geom, 5)::json AS geometry,
            CASE WHEN e.geom IS NULL THEN NULL ELSE ST_AsGeoJSON(ST_PointOnSurface(e.geom), 5)::json END AS anchor,
            (SELECT count(*) FROM event_evidence ee WHERE ee.event_id = e.id)::int AS evidence_count,
            (SELECT count(DISTINCT coalesce(r.syndication_group, r.source_id || ':' || r.id))
               FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id
              WHERE ee.event_id = e.id AND ee.role IN ('supports','disputes','corrects') AND r.record_status <> 'retracted')::int AS independent_reports,
            (SELECT max(r.published_at) FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id WHERE ee.event_id = e.id) AS latest_published,
            (SELECT bool_or(r.source_type = 'official') FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id WHERE ee.event_id = e.id AND ee.role IN ('supports','corrects')) AS has_official,
            (SELECT array_agg(DISTINCT r.source_id) FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id WHERE ee.event_id = e.id) AS source_ids
       FROM events e
      WHERE ${where}
      -- Future-dated items (e.g. alerts that start later) are ranked as "now" so they don't crowd out current located events.
      ORDER BY LEAST(coalesce(e.occurred_start, e.updated_at), now()) DESC, (e.geom IS NULL), e.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const more = rows.length > limit;
  return { items: rows.slice(0, limit), nextCursor: more ? (f.cursor ?? 0) + limit : null };
}

/** Records that belong to no event (unlocated, unrelated, unverified leads) — kept visible, never forced onto the map. */
export async function listUngrouped(ctx: RequestContext, f: { since?: string | null; until?: string | null; limit?: number }) {
  return q(
    `SELECT r.id, r.title, r.publisher, r.source_type, r.category, r.published_at, r.location_type, r.location_label, r.evidence_state, r.record_status, r.synthetic
       FROM source_records r
      WHERE r.workspace_id = $1 AND NOT EXISTS (SELECT 1 FROM event_evidence ee WHERE ee.record_id = r.id)
        AND ($2::timestamptz IS NULL OR coalesce(r.occurred_end, r.occurred_start, r.published_at) >= $2)
        AND ($3::timestamptz IS NULL OR coalesce(r.occurred_start, r.published_at) <= $3)
      ORDER BY r.published_at DESC NULLS LAST, r.id LIMIT $4`,
    [ctx.workspaceId, f.since ?? null, f.until ?? null, Math.min(f.limit ?? 50, 200)],
  );
}

export async function getEvent(ctx: RequestContext, id: string) {
  const ev = await q1(
    `SELECT e.*, ST_AsGeoJSON(e.geom, 5)::json AS geometry, CASE WHEN e.geom IS NULL THEN NULL ELSE ST_AsGeoJSON(ST_PointOnSurface(e.geom), 5)::json END AS anchor
       FROM events e WHERE e.id = $1 AND e.workspace_id = $2`,
    [id, ctx.workspaceId],
  );
  if (!ev) throw new AppError("not_found", "Event not found in this workspace.");
  delete (ev as Record<string, unknown>).geom;
  const evidence = await q(
    `SELECT ee.role, ee.rationale, ee.method, r.id, r.source_id, r.publisher, r.source_type, r.title, r.excerpt, r.canonical_url, r.category,
            r.published_at, r.source_updated_at, r.first_retrieved_at, r.occurred_start, r.occurred_end, r.occurred_precision, r.original_time_text,
            r.location_type, r.location_label, r.location_support, r.precision_m, r.evidence_state, r.record_status, r.syndication_group,
            r.original_record_id, r.corrects_record_id, r.current_version, r.rights, r.synthetic, ST_AsGeoJSON(r.geom, 5)::json AS geometry,
            (SELECT json_agg(json_build_object('version', v.version, 'title', v.title, 'retrievedAt', v.retrieved_at, 'note', v.change_note) ORDER BY v.version) FROM source_versions v WHERE v.record_id = r.id) AS versions
       FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id
      WHERE ee.event_id = $1
      ORDER BY r.published_at NULLS LAST, r.id`,
    [id],
  );
  const claims = await q(`SELECT id, statement, kind, supports, conflicts, review, status, superseded_by FROM claims WHERE event_id = $1 ORDER BY created_at, id`, [id]);
  const families = new Map(REGISTRY.map((m) => [m.id, m.family]));
  const indep = new Set<string>();
  for (const e of evidence as { source_id: string; role: string; record_status: string; syndication_group: string | null }[]) {
    if (["supports", "disputes", "corrects"].includes(e.role) && e.record_status !== "retracted") indep.add(families.get(e.source_id) ?? e.source_id);
  }
  return { event: ev, evidence, claims, independentFamilies: Array.from(indep) };
}

export async function getRecord(ctx: RequestContext, id: string) {
  const r = await q1(
    `SELECT r.id, r.source_id, r.external_id, r.publisher, r.source_type, r.title, r.excerpt, r.canonical_url, r.category, r.language,
            r.published_at, r.source_updated_at, r.first_retrieved_at, r.last_seen_at, r.occurred_start, r.occurred_end, r.occurred_precision,
            r.original_time_text, r.source_timezone, r.location_type, r.location_label, r.location_support, r.precision_m, r.evidence_state,
            r.record_status, r.syndication_group, r.original_record_id, r.corrects_record_id, r.current_version, r.severity, r.severity_basis,
            r.rights, r.synthetic, r.protected, r.protected_reason, r.redacted_fields, ST_AsGeoJSON(r.geom, 5)::json AS geometry
       FROM source_records r WHERE r.id = $1 AND r.workspace_id = $2 AND (NOT r.protected OR $3)`,
    [id, ctx.workspaceId, seesProtected(ctx)],
  );
  if (!r) throw new AppError("not_found", "Record not found in this workspace, or it is protected and your role cannot view it.");
  const redactions = await q(`SELECT field, reason, created_by, created_at FROM record_redactions WHERE record_id = $1 AND workspace_id = $2 ORDER BY created_at`, [id, ctx.workspaceId]);
  const versions = await q(`SELECT version, title, excerpt, retrieved_at, change_note, content_hash FROM source_versions WHERE record_id = $1 ORDER BY version`, [id]);
  const events = await q(`SELECT e.id, e.title, ee.role FROM event_evidence ee JOIN events e ON e.id = ee.event_id WHERE ee.record_id = $1`, [id]);
  return { record: r, versions, events, redactions, source: REGISTRY.find((m) => m.id === (r as { source_id: string }).source_id) ?? null };
}

/** Timeline buckets from the same filter as the map/feed. Unknown-time records reported separately. */
export async function timeline(ctx: RequestContext, f: EventFilter & { buckets?: number }) {
  const since = f.since ?? null;
  const until = f.until ?? null;
  const params: unknown[] = [];
  const where = filterSql(ctx, { ...f, since: null, until: null }, params);
  const range = await q1<{ lo: string | null; hi: string | null }>(`SELECT min(e.occurred_start) AS lo, max(coalesce(e.occurred_end, e.occurred_start)) AS hi FROM events e WHERE ${where}`, params);
  const lo = since ?? range?.lo;
  const hi = until ?? range?.hi;
  if (!lo || !hi) return { buckets: [], unknownTime: 0, bucketSeconds: 0, since: lo, until: hi };
  const n = Math.min(Math.max(f.buckets ?? 24, 4), 96);
  const span = Math.max(new Date(hi).getTime() - new Date(lo).getTime(), 3600_000);
  const bucketSeconds = Math.ceil(span / n / 1000);
  params.push(lo, bucketSeconds, n);
  const rows = await q<{ b: number; n: number; exact: number; approx: number }>(
    `SELECT s.b, count(*)::int AS n,
            count(*) FILTER (WHERE s.p = 'exact')::int AS exact,
            count(*) FILTER (WHERE s.p <> 'exact')::int AS approx
       FROM (SELECT floor(extract(epoch FROM (e.occurred_start - $${params.length - 2}::timestamptz)) / $${params.length - 1}::int)::int AS b, e.occurred_precision AS p
               FROM events e WHERE ${where} AND e.occurred_start IS NOT NULL AND e.occurred_start >= $${params.length - 2}::timestamptz) s
      WHERE s.b < $${params.length}::int
      GROUP BY s.b ORDER BY s.b`,
    params,
  );
  const unknown = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM events e WHERE ${where} AND e.occurred_start IS NULL`, params.slice(0, params.length - 3));
  const buckets = Array.from({ length: n }, (_, i) => {
    const r = rows.find((x) => x.b === i);
    const start = new Date(new Date(lo).getTime() + i * bucketSeconds * 1000).toISOString();
    return { index: i, start, end: new Date(new Date(start).getTime() + bucketSeconds * 1000).toISOString(), count: r?.n ?? 0, exact: r?.exact ?? 0, approximate: r?.approx ?? 0 };
  });
  return { buckets, unknownTime: unknown?.n ?? 0, bucketSeconds, since: lo, until: hi };
}

/** Graph neighborhood: nodes/edges from `links` + event evidence, each edge carrying its evidence record. */
export async function graph(ctx: RequestContext, opts: { focus?: string | null; limitNodes?: number; rels?: string[] }) {
  const edges = await q<{ id: string; from_type: string; from_id: string; to_type: string; to_id: string; rel: string; evidence_record_id: string | null; rationale: string; method: string; reviewed: boolean; created_at: string; evidence_title: string | null }>(
    `SELECT l.id, l.from_type, l.from_id, l.to_type, l.to_id, l.rel, l.evidence_record_id, l.rationale, l.method, l.reviewed, l.created_at, r.title AS evidence_title
       FROM links l LEFT JOIN source_records r ON r.id = l.evidence_record_id
      WHERE l.workspace_id = $1 AND l.notebook_id IS NULL AND (cardinality($2::text[]) = 0 OR l.rel = ANY($2::text[]))
      ORDER BY l.created_at, l.id LIMIT 200`,
    [ctx.workspaceId, opts.rels ?? []],
  );
  const ids = new Map<string, string>();
  for (const e of edges) {
    ids.set(`${e.from_type}:${e.from_id}`, e.from_type);
    ids.set(`${e.to_type}:${e.to_id}`, e.to_type);
  }
  const evIds = [...ids.keys()].filter((k) => k.startsWith("event:")).map((k) => k.slice(6));
  const recIds = [...ids.keys()].filter((k) => k.startsWith("record:")).map((k) => k.slice(7));
  const evs = await q<{ id: string; title: string; state: string }>(`SELECT id, title, state FROM events WHERE workspace_id = $1 AND id = ANY($2)`, [ctx.workspaceId, evIds]);
  const recs = await q<{ id: string; title: string; publisher: string; source_type: string; record_status: string }>(`SELECT id, title, publisher, source_type, record_status FROM source_records WHERE workspace_id = $1 AND id = ANY($2)`, [ctx.workspaceId, recIds]);
  const labels = await q1<{ value: { topics: { id: string; label: string }[]; places: { id: string; label: string }[] } }>(`SELECT value FROM settings WHERE workspace_id = $1 AND key = 'labels'`, [ctx.workspaceId]);
  const label = (type: string, id: string): { label: string; detail?: string } => {
    if (type === "event") {
      const e = evs.find((x) => x.id === id);
      return { label: e?.title ?? id, detail: e?.state };
    }
    if (type === "record") {
      const r = recs.find((x) => x.id === id);
      return { label: r?.title ?? id, detail: r ? `${r.publisher} · ${r.source_type}${r.record_status !== "current" ? ` · ${r.record_status}` : ""}` : undefined };
    }
    if (type === "source") return { label: REGISTRY.find((m) => m.id === id)?.name ?? id, detail: "source" };
    if (type === "topic") return { label: labels?.value.topics.find((t) => t.id === id)?.label ?? id };
    if (type === "place") return { label: labels?.value.places.find((t) => t.id === id)?.label ?? id };
    return { label: id };
  };
  const nodes = [...ids.entries()].slice(0, opts.limitNodes ?? 100).map(([key, type]) => ({ key, type, id: key.slice(type.length + 1), ...label(type, key.slice(type.length + 1)) }));
  const nodeKeys = new Set(nodes.map((n) => n.key));
  return {
    nodes,
    edges: edges.filter((e) => nodeKeys.has(`${e.from_type}:${e.from_id}`) && nodeKeys.has(`${e.to_type}:${e.to_id}`)).map((e) => ({ ...e, from: `${e.from_type}:${e.from_id}`, to: `${e.to_type}:${e.to_id}` })),
    capped: ids.size > (opts.limitNodes ?? 100),
  };
}

export async function geoSummary(ctx: RequestContext, f: EventFilter) {
  const params: unknown[] = [];
  const where = filterSql(ctx, f, params);
  const byType = await q(`SELECT e.event_type AS key, count(*)::int AS n FROM events e WHERE ${where} GROUP BY 1 ORDER BY 2 DESC LIMIT 20`, params);
  const byState = await q(`SELECT e.state AS key, count(*)::int AS n FROM events e WHERE ${where} GROUP BY 1 ORDER BY 2 DESC`, params);
  const byPrecision = await q(`SELECT e.location_type AS key, count(*)::int AS n FROM events e WHERE ${where} GROUP BY 1 ORDER BY 2 DESC`, params);
  const total = await q1<{ n: number; located: number }>(`SELECT count(*)::int AS n, count(*) FILTER (WHERE e.geom IS NOT NULL)::int AS located FROM events e WHERE ${where}`, params);
  return { total: total?.n ?? 0, located: total?.located ?? 0, byType, byState, byPrecision };
}
