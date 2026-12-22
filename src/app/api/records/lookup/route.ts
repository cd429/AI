import { z } from "zod";
import { route, searchParams, requirePerm } from "@/lib/api";
import { requirePurpose, seesProtected } from "@/modules/governance/service";
import { q } from "@/lib/db";
import { audit } from "@/lib/audit";
import { providerForIdentifier } from "@/modules/sources/adapters/records";
import { runSource } from "@/modules/sources/runner";
import { manifest } from "@/modules/sources/registry";
export const dynamic = "force-dynamic";
const Q = z.object({ ref: z.string().trim().min(2).max(200) });
/**
 * Exact reference lookup inside the current workspace only: record id, source reference number, or exact title.
 * Returns candidates; it never asserts identity and never reaches outside stored records.
 */
export const GET = route({}, async ({ req, ctx }) => {
  const { ref: rawRef } = searchParams(req, Q);
  // Domains are matched on the bare host name (scheme and path dropped).
  const ref = providerForIdentifier(rawRef)?.sourceId === "rdap-domain" ? rawRef.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") : rawRef;
  requirePerm(ctx, "lookup");
  await requirePurpose(ctx, "an identifier lookup");
  const showProtected = seesProtected(ctx);
  // Training workspace only: partial name/title search inside the fictional training registry (every person invented).
  const nameSearch = ctx.synthetic && ref.length >= 3;
  const find = () => q(
    `SELECT r.id, r.source_id, r.external_id, r.title, r.publisher, r.source_type, r.published_at, r.occurred_start, r.occurred_precision,
            r.location_label, r.location_type, r.evidence_state, r.record_status, r.canonical_url, r.excerpt, r.current_version, r.synthetic, r.first_retrieved_at, r.category, r.raw_meta, r.source_updated_at, r.protected, r.redacted_fields,
            CASE WHEN r.id = $2 THEN 'record id' WHEN lower(r.external_id) = lower($2) THEN 'source reference' WHEN lower(r.title) = lower($2) THEN 'exact title' ELSE 'fictional name or title (training)' END AS matched_on
       FROM source_records r
      WHERE r.workspace_id = $1 AND (NOT r.protected OR $4) AND (r.id = $2 OR lower(r.external_id) = lower($2) OR lower(r.title) = lower($2)
             OR ($3::boolean AND r.source_id = 'fx-registry' AND r.synthetic AND r.title ILIKE '%' || replace(replace($2, '%', ''), '_', '') || '%'))
      ORDER BY r.published_at DESC NULLS LAST LIMIT 10`,
    [ctx.workspaceId, ref, nameSearch, showProtected],
  );
  let rows = await find();
  // Live workspace: an exact identifier the local index doesn't hold yet is resolved against the provider that issues it.
  let live: { sourceId: string; provider: string; kind: string; status: string; message?: string } | null = null;
  if (!ctx.synthetic && rows.length === 0) {
    const p = providerForIdentifier(ref);
    if (p) {
      const out = await runSource(p.sourceId, { trigger: "search", query: { terms: [ref] } });
      live = { sourceId: p.sourceId, provider: manifest(p.sourceId)?.name ?? p.sourceId, kind: p.kind, status: out.status, ...(out.message ? { message: out.message } : {}) };
      rows = await find();
    }
  }
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "record.lookup", result: `${rows.length} candidates`, mode: ctx.mode });
  return {
    ref,
    candidates: rows,
    live,
    scope: nameSearch
      ? "Stored records in this training workspace, including the fictional registry. No external lookup."
      : live
        ? `Stored records, then a live exact-identifier query to ${live.provider} (${live.kind}): ${live.status}.`
        : "Stored records in this workspace. Exact identifiers (CVE, LEI, ROR, DOI, FDA recall no., Federal Register doc no., domain name) are also resolved live at the issuing registry.",
  };
});
