import type { PoolClient } from "pg";
import { q, q1, tx } from "@/lib/db";
import { newId, sha256, stableId } from "@/lib/ids";
import type { Candidate } from "@/lib/types";
import type { SourceRights } from "@/modules/sources/types";

export interface UpsertStats {
  inserted: number;
  updated: number;
  unchanged: number;
  ids: string[];
}

export function contentHash(c: Pick<Candidate, "title" | "excerpt">) {
  return sha256(`${c.title.trim().toLowerCase()}\n${(c.excerpt ?? "").trim().toLowerCase()}`);
}

/**
 * Idempotent upsert of validated candidates into source_records + source_versions.
 * - Identity: (workspace, source, external_id) → deterministic record id
 * - Unchanged content → only last_seen_at moves (no new version, no alert)
 * - Changed content → new immutable version row; current_version increments
 * - Rights: excerpt dropped when the source does not permit excerpts
 */
export async function upsertCandidates(
  workspaceId: string,
  sourceId: string,
  candidates: Candidate[],
  opts: { synthetic: boolean; rights: SourceRights; retrievedAt?: string; extra?: Record<string, Partial<ExtraFields>> },
  client?: PoolClient,
): Promise<UpsertStats> {
  const run = async (c: PoolClient) => {
    const stats: UpsertStats = { inserted: 0, updated: 0, unchanged: 0, ids: [] };
    const now = opts.retrievedAt ?? new Date().toISOString();
    for (const cand of candidates) {
      const excerpt = opts.rights.excerpt ? cand.excerpt : null;
      const hash = contentHash({ title: cand.title, excerpt });
      const id = stableId("rec", workspaceId, sourceId, cand.externalId);
      const extra = opts.extra?.[cand.externalId] ?? {};
      const existing = await q1<{ content_hash: string; current_version: number }>(
        `SELECT content_hash, current_version FROM source_records WHERE id = $1 FOR UPDATE`,
        [id],
        c,
      );
      const geom = cand.geometry ? JSON.stringify(cand.geometry) : null;
      if (!existing) {
        await q(
          `INSERT INTO source_records (id, workspace_id, source_id, external_id, canonical_url, publisher, source_type, syndication_group,
             original_record_id, title, excerpt, language, category, published_at, source_updated_at, first_retrieved_at, last_seen_at,
             occurred_start, occurred_end, occurred_precision, source_timezone, original_time_text, location_type, location_label, location_support,
             precision_m, geom, evidence_state, record_status, corrects_record_id, severity, severity_basis, content_hash, rights, raw_meta, synthetic)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,
             CASE WHEN $26::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($26),4326) END,
             $27,$28,$29,$30,$31,$32,$33,$34,$35)`,
          [
            id, workspaceId, sourceId, cand.externalId, cand.canonicalUrl, cand.publisher, cand.sourceType, cand.syndicationGroup,
            extra.originalRecordId ?? null, cand.title, excerpt, cand.language, cand.category, cand.publishedAt, cand.sourceUpdatedAt, now,
            cand.occurredStart, cand.occurredEnd, cand.occurredPrecision, cand.sourceTimezone, cand.originalTimeText, cand.locationType,
            cand.locationLabel, cand.locationSupport, cand.precisionM, geom, cand.evidenceState, extra.recordStatus ?? "current",
            extra.correctsRecordId ?? null, cand.severity, cand.severityBasis, hash, JSON.stringify(opts.rights), JSON.stringify(cand.rawMeta), opts.synthetic,
          ],
          c,
        );
        await q(
          `INSERT INTO source_versions (id, record_id, version, title, excerpt, content_hash, retrieved_at, change_note) VALUES ($1,$2,1,$3,$4,$5,$6,'first retrieval')`,
          [newId("ver"), id, cand.title, excerpt, hash, now],
          c,
        );
        stats.inserted++;
      } else if (existing.content_hash === hash) {
        await q(`UPDATE source_records SET last_seen_at = $2, source_updated_at = COALESCE($3, source_updated_at) WHERE id = $1`, [id, now, cand.sourceUpdatedAt], c);
        stats.unchanged++;
      } else {
        const v = existing.current_version + 1;
        await q(
          `UPDATE source_records SET title=$2, excerpt=$3, content_hash=$4, current_version=$5, last_seen_at=$6, source_updated_at=$7,
             occurred_start=$8, occurred_end=$9, occurred_precision=$10, location_type=$11, location_label=$12,
             geom = CASE WHEN $13::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($13),4326) END,
             evidence_state=$14, severity=$15, severity_basis=$16 WHERE id=$1`,
          [id, cand.title, excerpt, hash, v, now, cand.sourceUpdatedAt, cand.occurredStart, cand.occurredEnd, cand.occurredPrecision, cand.locationType, cand.locationLabel, geom, cand.evidenceState, cand.severity, cand.severityBasis],
          c,
        );
        await q(
          `INSERT INTO source_versions (id, record_id, version, title, excerpt, content_hash, retrieved_at, change_note) VALUES ($1,$2,$3,$4,$5,$6,$7,'upstream content changed')`,
          [newId("ver"), id, v, cand.title, excerpt, hash, now],
          c,
        );
        stats.updated++;
      }
      stats.ids.push(id);
    }
    return stats;
  };
  return client ? run(client) : tx(run);
}

export interface ExtraFields {
  originalRecordId: string;
  recordStatus: "current" | "superseded" | "retracted" | "withdrawn";
  correctsRecordId: string;
}

/**
 * Deterministic event grouping for live records.
 * - Each official product becomes one event (1:1) unless a cross-family seismic match is found.
 * - Earthquakes from independent families (USGS, EMSC) are grouped when origin times are within
 *   90 s and epicenters within 60 km; magnitude must differ by < 0.6. Rationale stored.
 * - Records without time AND location are not turned into events (they stay searchable records).
 */
export async function groupLiveEvents(workspaceId: string, recordIds: string[], client?: PoolClient) {
  if (recordIds.length === 0) return { created: 0, linked: 0 };
  const run = async (c: PoolClient) => {
    let created = 0;
    let linked = 0;
    const rows = await q<{ id: string; source_id: string; category: string; title: string; summary: string | null; occurred_start: string | null; occurred_end: string | null; occurred_precision: string; location_type: string; location_label: string | null; has_geom: boolean; severity: string; severity_basis: string | null }>(
      `SELECT r.id, r.source_id, r.category, r.title, r.excerpt AS summary, r.occurred_start, r.occurred_end, r.occurred_precision,
              r.location_type, r.location_label, r.geom IS NOT NULL AS has_geom, r.severity, r.severity_basis
         FROM source_records r
        WHERE r.workspace_id = $1 AND r.id = ANY($2) AND r.record_status = 'current'
          AND NOT EXISTS (SELECT 1 FROM event_evidence ee WHERE ee.record_id = r.id)`,
      [workspaceId, recordIds],
      c,
    );
    for (const r of rows) {
      if (!r.has_geom && !r.occurred_start && r.location_type !== "country") continue;
      if (r.category === "earthquake") {
        const match = await q1<{ event_id: string; source_id: string }>(
          `SELECT ee.event_id, o.source_id
             FROM source_records me
             JOIN source_records o ON o.workspace_id = me.workspace_id AND o.category = 'earthquake' AND o.source_id <> me.source_id
             JOIN event_evidence ee ON ee.record_id = o.id
            WHERE me.id = $1
              AND abs(extract(epoch FROM (o.occurred_start - me.occurred_start))) <= 90
              AND ST_DWithin(o.geom::geography, me.geom::geography, 60000)
              AND abs(coalesce((o.raw_meta->>'mag')::float, 0) - coalesce((me.raw_meta->>'mag')::float, 0)) < 0.6
            LIMIT 1`,
          [r.id],
          c,
        );
        if (match) {
          await q(
            `INSERT INTO event_evidence (event_id, record_id, role, rationale, method) VALUES ($1,$2,'supports',$3,'deterministic') ON CONFLICT DO NOTHING`,
            [match.event_id, r.id, `Independent seismic network report matched by origin time (≤90 s), epicenter (≤60 km) and magnitude (Δ<0.6) to ${match.source_id}`],
            c,
          );
          await q(`UPDATE events SET state = 'corroborated', updated_at = now(), version = version + 1 WHERE id = $1`, [match.event_id], c);
          linked++;
          continue;
        }
      }
      const eid = stableId("evt", workspaceId, r.id);
      await q(
        `INSERT INTO events (id, workspace_id, event_type, title, summary, occurred_start, occurred_end, occurred_precision, location_type, location_label, geom,
                             state, severity, severity_basis, grouping_method, grouping_rationale, synthetic)
         SELECT $1, workspace_id, category, title, excerpt, occurred_start, occurred_end, occurred_precision, location_type, location_label, geom,
                'reported', severity, severity_basis, 'deterministic-v1', 'Single official product; no cross-source grouping matched.', false
           FROM source_records WHERE id = $2
         ON CONFLICT (id) DO NOTHING`,
        [eid, r.id],
        c,
      );
      await q(
        `INSERT INTO event_evidence (event_id, record_id, role, rationale, method) VALUES ($1,$2,'supports','Source product','deterministic') ON CONFLICT DO NOTHING`,
        [eid, r.id],
        c,
      );
      created++;
    }
    return { created, linked };
  };
  return client ? run(client) : tx(run);
}

/** Propagate upstream changes to the 1:1 events they back (title/time/geometry). */
export async function refreshLiveEvents(workspaceId: string, recordIds: string[], client?: PoolClient) {
  const run = async (c: PoolClient) => {
    await q(
      `UPDATE events e SET title = r.title, summary = r.excerpt, occurred_start = r.occurred_start, occurred_end = r.occurred_end,
              geom = r.geom, severity = r.severity, updated_at = now(), version = e.version + 1
         FROM event_evidence ee JOIN source_records r ON r.id = ee.record_id
        WHERE ee.event_id = e.id AND e.workspace_id = $1 AND r.id = ANY($2) AND e.grouping_method = 'deterministic-v1'
          AND (e.title <> r.title OR e.occurred_start IS DISTINCT FROM r.occurred_start)`,
      [workspaceId, recordIds],
      c,
    );
  };
  return client ? run(client) : tx(run);
}
