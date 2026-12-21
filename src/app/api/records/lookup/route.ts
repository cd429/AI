import { z } from "zod";
import { route, searchParams } from "@/lib/api";
import { q } from "@/lib/db";
import { audit } from "@/lib/audit";
export const dynamic = "force-dynamic";
const Q = z.object({ ref: z.string().trim().min(2).max(200) });
/**
 * Exact reference lookup inside the current workspace only: record id, source reference number, or exact title.
 * Returns candidates; it never asserts identity and never reaches outside stored records.
 */
export const GET = route({}, async ({ req, ctx }) => {
  const { ref } = searchParams(req, Q);
  const rows = await q(
    `SELECT r.id, r.source_id, r.external_id, r.title, r.publisher, r.source_type, r.published_at, r.occurred_start, r.occurred_precision,
            r.location_label, r.location_type, r.evidence_state, r.record_status, r.canonical_url, r.excerpt, r.current_version, r.synthetic, r.first_retrieved_at,
            CASE WHEN r.id = $2 THEN 'record id' WHEN lower(r.external_id) = lower($2) THEN 'source reference' ELSE 'exact title' END AS matched_on
       FROM source_records r
      WHERE r.workspace_id = $1 AND (r.id = $2 OR lower(r.external_id) = lower($2) OR lower(r.title) = lower($2))
      ORDER BY r.published_at DESC NULLS LAST LIMIT 10`,
    [ctx.workspaceId, ref],
  );
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "record.lookup", result: `${rows.length} candidates`, mode: ctx.mode });
  return { ref, candidates: rows, scope: "Stored records in this workspace only. No external lookup." };
});
