import { z } from "zod";
import { q, q1, tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { newId, sha256 } from "@/lib/ids";
import { audit } from "@/lib/audit";
import type { RequestContext } from "@/lib/context";
import { REGISTRY } from "@/modules/sources/registry";
import { displayTimezone, getRun } from "@/modules/search/engine";

export const ReportCreate = z.object({
  kind: z.enum(["digest", "geographic", "comparison", "notebook", "custom"]),
  title: z.string().trim().min(1).max(160).optional(),
  runId: z.string().max(40).optional(),
  notebookId: z.string().max(40).optional(),
  eventIds: z.array(z.string().max(40)).max(30).optional(),
});

export interface ReportContent {
  header: { title: string; generatedAt: string; mode: string; timezone: string; workspace: string; synthetic: boolean; author: string; scenarioTime: string | null; label: string };
  scope: { question: string | null; since: string | null; until: string | null; region: string | null; filters: string[]; searched: { source: string; status: string; returned: number }[]; notSearched: { source: string; reason: string }[] };
  executiveSummary: { text: string; refs: string[] }[];
  findings: { heading: string; items: { statement: string; kind: string; review: string; refs: string[]; conflicts: string[] }[] }[];
  chronology: { at: string | null; precision: string; text: string; refs: string[] }[];
  evidence: { ref: string; recordId: string | null; attachmentId?: string; version: number | null; title: string; publisher: string; url: string | null; published: string | null; occurred: string | null; occurredPrecision: string | null; retrieved: string | null; status: string; excerpt: string | null; excerptPolicy: string; relevance: string; changedSincePrevious?: boolean }[];
  notes: { label: string; body: string; refs: string[] }[];
  gaps: string[];
  methodology: string[];
  tasks: string[];
  review: { status: string; note: string | null; reviewedAt: string | null };
}

async function evidenceRows(ws: string, ids: string[]) {
  if (!ids.length) return [];
  return q<{ id: string; current_version: number; title: string; publisher: string; canonical_url: string | null; published_at: string | null; occurred_start: string | null; occurred_precision: string; first_retrieved_at: string; record_status: string; evidence_state: string; excerpt: string | null; rights: { export?: boolean; excerpt?: boolean }; source_type: string; source_id: string }>(
    `SELECT id, current_version, title, publisher, canonical_url, published_at, occurred_start, occurred_precision, first_retrieved_at, record_status, evidence_state, excerpt, rights, source_type, source_id
       FROM source_records WHERE workspace_id = $1 AND id = ANY($2) ORDER BY published_at NULLS LAST, id`,
    [ws, ids],
  );
}

export async function buildContent(ctx: RequestContext, input: z.infer<typeof ReportCreate>, prev?: Record<string, number>): Promise<{ content: ReportContent; sourceVersions: Record<string, number> }> {
  const tz = await displayTimezone(ctx);
  const nowIso = new Date().toISOString();
  let title = input.title ?? "";
  const scope: ReportContent["scope"] = { question: null, since: null, until: null, region: null, filters: [], searched: [], notSearched: [] };
  let eventIds = input.eventIds ?? [];
  let extraRecordIds: string[] = [];
  const notes: ReportContent["notes"] = [];
  const tasks: string[] = [];
  const gaps: string[] = [];
  let attachments: ReportContent["evidence"] = [];

  if (input.runId) {
    const run = await getRun(ctx, input.runId);
    scope.question = run.plan.originalText;
    scope.since = run.plan.since;
    scope.until = run.plan.until;
    scope.region = run.plan.region?.label ?? null;
    if (run.plan.sourceTypes.length) scope.filters.push(`source types: ${run.plan.sourceTypes.join(", ")}`);
    if (run.plan.excludeUnverified) scope.filters.push("unverified leads excluded");
    for (const o of run.coverage) {
      if (["complete", "cached", "stale"].includes(o.status)) scope.searched.push({ source: o.name, status: o.status, returned: o.returned });
      else scope.notSearched.push({ source: o.name, reason: `${o.status}${o.reason ? ` — ${o.reason}` : ""}` });
      if (["unavailable", "error", "timeout", "rate-limited"].includes(o.status)) gaps.push(`${o.name} could not be searched (${o.status}).`);
      if (o.status === "cached") gaps.push(`${o.name} was unreachable; results are from records retrieved earlier.`);
    }
    const evs = await q<{ event_id: string }>(`SELECT DISTINCT ee.event_id FROM search_hits h JOIN event_evidence ee ON ee.record_id = h.record_id WHERE h.run_id = $1`, [input.runId]);
    eventIds = Array.from(new Set([...eventIds, ...evs.map((e) => e.event_id)]));
    const ungrouped = await q<{ record_id: string }>(`SELECT h.record_id FROM search_hits h WHERE h.run_id = $1 AND NOT EXISTS (SELECT 1 FROM event_evidence ee WHERE ee.record_id = h.record_id) ORDER BY h.rank LIMIT 20`, [input.runId]);
    extraRecordIds = ungrouped.map((u) => u.record_id);
    if (!title) title = `${input.kind === "digest" ? "Developments digest" : input.kind === "geographic" ? "Geographic situation brief" : input.kind === "comparison" ? "Source comparison" : "Research report"}: ${run.plan.originalText.slice(0, 80)}`;
  }
  if (input.notebookId) {
    const nb = await q1<{ title: string; purpose: string }>(`SELECT title, purpose FROM notebooks WHERE id = $1 AND workspace_id = $2`, [input.notebookId, ctx.workspaceId]);
    if (!nb) throw new AppError("not_found", "Notebook not found.");
    if (!title) title = `Notebook summary: ${nb.title}`;
    scope.question = `Notebook purpose: ${nb.purpose}`;
    const items = await q<{ id: string; record_id: string | null; attachment_id: string | null; filename: string | null; sha256: string | null; att_status: string | null; text_preview: string | null; imported_at: string | null; provenance: string | null; user_supplied_time: string | null }>(
      `SELECT i.id, i.record_id, i.attachment_id, a.filename, a.sha256, a.status AS att_status, a.text_preview, a.created_at AS imported_at, a.provenance, a.user_supplied_time
         FROM notebook_items i LEFT JOIN attachments a ON a.id = i.attachment_id WHERE i.notebook_id = $1 ORDER BY i.added_at`,
      [input.notebookId],
    );
    extraRecordIds.push(...items.filter((i) => i.record_id).map((i) => i.record_id!));
    const links = await q<{ event_id: string }>(`SELECT DISTINCT ee.event_id FROM event_evidence ee WHERE ee.record_id = ANY($1)`, [items.filter((i) => i.record_id).map((i) => i.record_id)]);
    eventIds = Array.from(new Set([...eventIds, ...links.map((l) => l.event_id)]));
    attachments = items
      .filter((i) => i.attachment_id && i.att_status === "accepted")
      .map((i) => ({
        ref: "",
        recordId: null,
        attachmentId: i.attachment_id!,
        version: 1,
        title: i.filename ?? "attachment",
        publisher: "Owner upload (authorized notebook material)",
        url: null,
        published: null,
        occurred: null,
        occurredPrecision: i.user_supplied_time ? `user-supplied: ${i.user_supplied_time}` : null,
        retrieved: i.imported_at,
        status: `sha256 ${i.sha256?.slice(0, 16)}…`,
        excerpt: null,
        excerptPolicy: "attachment content not reproduced in exports",
        relevance: i.provenance ?? "Owner-provided",
      }));
    const ns = await q<{ label: string; body: string; supporting: string[] }>(`SELECT label, body, supporting FROM notes WHERE notebook_id = $1 ORDER BY coalesce(occurred_at, created_at)`, [input.notebookId]);
    const itemMap = new Map(items.map((i) => [i.id, i.record_id ?? i.attachment_id ?? ""]));
    for (const n of ns) notes.push({ label: n.label, body: n.body, refs: n.supporting.map((s) => itemMap.get(s) ?? "").filter(Boolean) });
    const ts = await q<{ text: string }>(`SELECT text FROM review_tasks WHERE notebook_id = $1 AND status = 'open' ORDER BY created_at`, [input.notebookId]);
    tasks.push(...ts.map((t) => t.text));
  }
  if (!title) title = "Custom report";

  const events = eventIds.length
    ? await q<{ id: string; title: string; occurred_start: string | null; occurred_precision: string; location_label: string | null; location_type: string; state: string }>(
        `SELECT id, title, occurred_start, occurred_precision, location_label, location_type, state FROM events WHERE workspace_id = $1 AND id = ANY($2) ORDER BY occurred_start NULLS LAST, id`,
        [ctx.workspaceId, eventIds],
      )
    : [];
  const claims = events.length ? await q<{ id: string; event_id: string; statement: string; kind: string; supports: string[]; conflicts: string[]; review: string; status: string }>(`SELECT * FROM claims WHERE event_id = ANY($1) ORDER BY created_at, id`, [events.map((e) => e.id)]) : [];
  const evid = await q<{ record_id: string; event_id: string; role: string; rationale: string }>(`SELECT record_id, event_id, role, rationale FROM event_evidence WHERE event_id = ANY($1)`, [events.map((e) => e.id)]);
  const allRecordIds = Array.from(new Set([...evid.map((e) => e.record_id), ...extraRecordIds, ...claims.flatMap((c) => [...c.supports, ...c.conflicts])]));
  const recs = await evidenceRows(ctx.workspaceId, allRecordIds);
  const refOf = new Map<string, string>();
  recs.forEach((r, i) => refOf.set(r.id, `S${i + 1}`));
  attachments.forEach((a, i) => {
    a.ref = `A${i + 1}`;
    refOf.set(a.attachmentId!, a.ref);
  });
  const refs = (ids: string[]) => ids.map((i) => refOf.get(i)).filter((x): x is string => !!x);
  const sourceVersions: Record<string, number> = Object.fromEntries(recs.map((r) => [r.id, r.current_version]));

  const findings: ReportContent["findings"] = [];
  const retracted = new Set(recs.filter((r) => r.record_status === "retracted").map((r) => r.id));
  const known = claims.filter((c) => c.status === "current" && c.review === "supported" && !c.conflicts.length);
  const unconf = claims.filter((c) => c.status === "current" && (c.review === "needs-review" || (c.review === "supported" && c.conflicts.length)));
  const corrected = claims.filter((c) => c.status === "superseded" || c.supports.some((s) => retracted.has(s)));
  const insufficient = claims.filter((c) => c.status === "current" && c.review === "insufficient" && !c.supports.some((s) => retracted.has(s)));
  const fmt = (c: (typeof claims)[number]) => ({ statement: c.statement, kind: c.kind, review: c.review, refs: refs(c.supports), conflicts: refs(c.conflicts) });
  if (known.length) findings.push({ heading: "Supported by cited sources", items: known.map(fmt) });
  if (unconf.length) findings.push({ heading: "Reported but disputed or awaiting review", items: unconf.map(fmt) });
  if (corrected.length) findings.push({ heading: "Corrected, superseded or retracted", items: corrected.map(fmt) });
  if (insufficient.length) findings.push({ heading: "Insufficient evidence (needs source)", items: insufficient.map(fmt) });
  // Events without curated claims: one reported finding per event from its supporting records.
  const uncl = events.filter((e) => !claims.some((c) => c.event_id === e.id));
  if (uncl.length) {
    findings.push({
      heading: "Reported developments (not individually assessed)",
      items: uncl.map((e) => ({ statement: `${e.title}${e.location_label ? ` — ${e.location_label}` : ""}`, kind: "reported", review: "needs-review", refs: refs(evid.filter((x) => x.event_id === e.id && x.role !== "retracted").map((x) => x.record_id)), conflicts: [] })),
    });
  }
  for (const c of insufficient) gaps.push(`“${c.statement}” — not supported by an independent or official source.`);

  const execSummary: ReportContent["executiveSummary"] = [];
  if (ctx.synthetic) execSummary.push({ text: "TRAINING • FICTIONAL — every source and event in this report is synthetic.", refs: [] });
  for (const c of known.slice(0, 3)) execSummary.push({ text: c.statement, refs: refs(c.supports) });
  for (const c of unconf.slice(0, 2)) execSummary.push({ text: `Disputed: ${c.statement}`, refs: [...refs(c.supports), ...refs(c.conflicts)] });
  if (!known.length && !unconf.length && events.length) for (const e of events.slice(0, 3)) execSummary.push({ text: `Reported: ${e.title}`, refs: refs(evid.filter((x) => x.event_id === e.id).map((x) => x.record_id)) });
  if (!execSummary.length || (ctx.synthetic && execSummary.length === 1)) execSummary.push({ text: "No assessed findings in this scope. Absence of records is not evidence that nothing happened.", refs: [] });

  const chronology: ReportContent["chronology"] = recs
    .filter((r) => r.published_at || r.occurred_start)
    .map((r) => ({ at: r.occurred_start ?? r.published_at, precision: r.occurred_start ? r.occurred_precision : "published time (occurrence unknown)", text: `${r.publisher}: ${r.title}${r.record_status !== "current" ? ` [${r.record_status}]` : ""}`, refs: refs([r.id]) }))
    .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));

  const roleFor = new Map(evid.map((e) => [e.record_id, `${e.role}: ${e.rationale}`]));
  const evidence: ReportContent["evidence"] = [
    ...recs.map((r) => {
      const canExport = r.rights?.export !== false;
      return {
        ref: refOf.get(r.id)!,
        recordId: r.id,
        version: r.current_version,
        title: canExport ? r.title : "[title withheld: source rights do not permit export]",
        publisher: r.publisher,
        url: r.canonical_url,
        published: r.published_at,
        occurred: r.occurred_start,
        occurredPrecision: r.occurred_precision,
        retrieved: r.first_retrieved_at,
        status: `${r.record_status}${r.evidence_state !== "reported" ? ` / ${r.evidence_state}` : ""}`,
        excerpt: canExport && r.rights?.excerpt !== false && r.record_status !== "retracted" ? r.excerpt : null,
        excerptPolicy: !canExport ? "link only (export not permitted)" : r.record_status === "retracted" ? "excerpt withheld (retracted)" : r.rights?.excerpt === false ? "metadata only" : "permitted excerpt",
        relevance: roleFor.get(r.id) ?? "Matched the search scope",
        ...(prev && prev[r.id] !== undefined && prev[r.id] !== r.current_version ? { changedSincePrevious: true } : {}),
      };
    }),
    ...attachments,
  ];
  const familySet = new Set(recs.map((r) => REGISTRY.find((m) => m.id === r.source_id)?.family ?? r.source_id));
  const methodology = [
    "Deterministic pipeline: query parser, lexical full-text search, syndication grouping, stored claim review states. No language model wrote the findings.",
    `${recs.length} source record version(s) from ${familySet.size} independent source famil${familySet.size === 1 ? "y" : "ies"}; syndicated copies are not counted as independent corroboration.`,
    "Times are shown in UTC in data tables; occurrence, publication and retrieval times are kept separate.",
    "“Reviewed by owner” records the owner's own review only; it is not third-party verification or certification.",
  ];
  if (prev) {
    const changed = evidence.filter((e) => e.changedSincePrevious).length;
    methodology.push(`Regenerated from current source versions; ${changed} cited record(s) changed since the previous report version.`);
  }
  if (!tasks.length) tasks.push("Check the official sources linked above for updates before relying on this report.");

  const content: ReportContent = {
    header: { title, generatedAt: nowIso, mode: ctx.mode, timezone: tz, workspace: ctx.synthetic ? "Training workspace (synthetic)" : "Personal public research", synthetic: ctx.synthetic, author: ctx.actor === "usr_owner" ? "Local owner" : "Demo evaluator", scenarioTime: ctx.synthetic ? "2026-12-20T22:00:00.000Z" : null, label: ctx.synthetic ? "Training • Fictional" : "Draft for owner review — not an official or agency document" },
    scope,
    executiveSummary: execSummary,
    findings,
    chronology,
    evidence,
    notes,
    gaps,
    methodology,
    tasks,
    review: { status: "draft", note: null, reviewedAt: null },
  };
  return { content, sourceVersions };
}

export async function createReport(ctx: RequestContext, input: z.infer<typeof ReportCreate>) {
  if (!input.runId && !input.notebookId && !input.eventIds?.length) throw new AppError("validation_failed", "A report needs a search snapshot, notebook or selected events.");
  const { content, sourceVersions } = await buildContent(ctx, input);
  const id = newId("rpt");
  await tx(async (c) => {
    await q(`INSERT INTO reports (id, workspace_id, notebook_id, kind, title) VALUES ($1,$2,$3,$4,$5)`, [id, ctx.workspaceId, input.notebookId ?? null, input.kind, content.header.title], c);
    await q(`INSERT INTO report_versions (id, report_id, version, content, snapshot_at, source_versions, provider) VALUES ($1,$2,1,$3,now(),$4,'deterministic')`, [newId("rv"), id, JSON.stringify({ ...content, input }), JSON.stringify(sourceVersions)], c);
  });
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "report.create", targetType: "report", targetId: id, result: "ok", mode: ctx.mode });
  return { id };
}

async function own(ctx: RequestContext, id: string) {
  const r = await q1<{ id: string; current_version: number; status: string; notebook_id: string | null; title: string; kind: string }>(`SELECT id, current_version, status, notebook_id, title, kind FROM reports WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  if (!r) throw new AppError("not_found", "Report not found.");
  return r;
}

export async function listReports(ctx: RequestContext) {
  return q(`SELECT id, title, kind, status, current_version, notebook_id, created_at, updated_at FROM reports WHERE workspace_id = $1 ORDER BY updated_at DESC`, [ctx.workspaceId]);
}

export async function getReport(ctx: RequestContext, id: string, version?: number) {
  const r = await own(ctx, id);
  const v = await q1<{ version: number; content: ReportContent & { input: z.infer<typeof ReportCreate> }; snapshot_at: string; source_versions: Record<string, number>; review_note: string | null; created_at: string }>(
    `SELECT version, content, snapshot_at, source_versions, review_note, created_at FROM report_versions WHERE report_id = $1 AND version = $2`,
    [id, version ?? r.current_version],
  );
  if (!v) throw new AppError("not_found", "Report version not found.");
  const versions = await q(`SELECT version, created_at, review_note FROM report_versions WHERE report_id = $1 ORDER BY version`, [id]);
  const exports = await q(`SELECT format, version, sha256, created_at FROM exports WHERE report_id = $1 ORDER BY created_at DESC LIMIT 20`, [id]);
  return { report: r, version: v, versions, exports };
}

/** New immutable version from current source versions; prior versions are never re-rendered with new text. */
export async function regenerate(ctx: RequestContext, id: string) {
  const r = await own(ctx, id);
  const cur = await q1<{ content: { input: z.infer<typeof ReportCreate> }; source_versions: Record<string, number> }>(`SELECT content, source_versions FROM report_versions WHERE report_id = $1 AND version = $2`, [id, r.current_version]);
  const { content, sourceVersions } = await buildContent(ctx, { ...cur!.content.input, title: r.title }, cur!.source_versions);
  const v = r.current_version + 1;
  await tx(async (c) => {
    await q(`INSERT INTO report_versions (id, report_id, version, content, snapshot_at, source_versions, provider) VALUES ($1,$2,$3,$4,now(),$5,'deterministic')`, [newId("rv"), id, v, JSON.stringify({ ...content, input: cur!.content.input }), JSON.stringify(sourceVersions)], c);
    await q(`UPDATE reports SET current_version = $2, status = 'draft', updated_at = now() WHERE id = $1`, [id, v], c);
  });
  return { version: v };
}

export const ReportEdit = z.object({
  expectedVersion: z.number().int().positive(),
  title: z.string().trim().min(1).max(160).optional(),
  executiveSummary: z.array(z.object({ text: z.string().max(1000), refs: z.array(z.string().max(10)).max(20) })).max(20).optional(),
  gaps: z.array(z.string().max(500)).max(30).optional(),
  tasks: z.array(z.string().max(500)).max(30).optional(),
});

/** Owner edits create a new version. A summary line citing a ref that doesn't exist is rejected. */
export async function editReport(ctx: RequestContext, id: string, input: z.infer<typeof ReportEdit>) {
  const r = await own(ctx, id);
  if (input.expectedVersion !== r.current_version) throw new AppError("conflict", `Report is at version ${r.current_version}; reload before editing.`);
  const cur = await q1<{ content: ReportContent & { input: unknown }; source_versions: Record<string, number> }>(`SELECT content, source_versions FROM report_versions WHERE report_id = $1 AND version = $2`, [id, r.current_version]);
  const content = structuredClone(cur!.content);
  const validRefs = new Set(content.evidence.map((e) => e.ref));
  if (input.executiveSummary) {
    for (const s of input.executiveSummary) for (const ref of s.refs) if (!validRefs.has(ref)) throw new AppError("validation_failed", `Citation ${ref} is not in this report's evidence table.`);
    content.executiveSummary = input.executiveSummary;
  }
  if (input.title) content.header.title = input.title;
  if (input.gaps) content.gaps = input.gaps;
  if (input.tasks) content.tasks = input.tasks;
  content.header.generatedAt = new Date().toISOString();
  const v = r.current_version + 1;
  await tx(async (c) => {
    await q(`INSERT INTO report_versions (id, report_id, version, content, snapshot_at, source_versions, provider, review_note) VALUES ($1,$2,$3,$4,now(),$5,'owner-edit','Owner edit')`, [newId("rv"), id, v, JSON.stringify(content), JSON.stringify(cur!.source_versions)], c);
    await q(`UPDATE reports SET current_version = $2, title = $3, status = 'draft', updated_at = now() WHERE id = $1`, [id, v, content.header.title], c);
  });
  return { version: v };
}

export async function reviewReport(ctx: RequestContext, id: string, input: { note: string; checklist: boolean[] }) {
  const r = await own(ctx, id);
  if (input.checklist.length < 4 || input.checklist.some((x) => !x)) throw new AppError("validation_failed", "Complete every item on the verification checklist before marking the report reviewed.");
  const cur = await q1<{ content: ReportContent }>(`SELECT content FROM report_versions WHERE report_id = $1 AND version = $2`, [id, r.current_version]);
  const unsupported = cur!.content.findings.flatMap((f) => f.items).filter((i) => i.refs.length === 0 && i.review !== "insufficient");
  if (unsupported.length) throw new AppError("validation_failed", `${unsupported.length} finding(s) have no citation; mark them insufficient or add a source first.`);
  await q(`UPDATE report_versions SET review_note = $3, content = jsonb_set(content, '{review}', $4::jsonb) WHERE report_id = $1 AND version = $2`, [id, r.current_version, input.note.slice(0, 1000), JSON.stringify({ status: "reviewed-by-owner", note: input.note.slice(0, 1000), reviewedAt: new Date().toISOString() })]);
  await q(`UPDATE reports SET status = 'reviewed-by-owner', updated_at = now() WHERE id = $1`, [id]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "report.review", targetType: "report", targetId: id, result: "reviewed-by-owner", mode: ctx.mode });
}

export async function recordExport(ctx: RequestContext, id: string, version: number, format: string, bytes: Buffer | string) {
  const hash = sha256(bytes);
  await q(`INSERT INTO exports (id, report_id, version, format, sha256) VALUES ($1,$2,$3,$4,$5)`, [newId("exp"), id, version, format, hash]);
  await q(`UPDATE reports SET status = CASE WHEN status = 'draft' THEN 'draft' ELSE 'exported' END, updated_at = now() WHERE id = $1`, [id]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: `report.export.${format}`, targetType: "report", targetId: id, result: "ok", mode: ctx.mode });
  return hash;
}

export async function deleteReport(ctx: RequestContext, id: string) {
  await own(ctx, id);
  await q(`DELETE FROM reports WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "report.delete", targetType: "report", targetId: id, result: "ok", mode: ctx.mode });
}
