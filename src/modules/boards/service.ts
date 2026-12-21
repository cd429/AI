import { q, q1, tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { audit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import type { RequestContext } from "@/lib/context";
import { REGISTRY } from "@/modules/sources/registry";
import { layoutBoard, type BoardLayout, type LayoutNode } from "./layout";

/** Initial card cap: the board shows the strongest results first; more are added only on explicit request. */
export const BOARD_RECORD_CAP = 36;
const EVENT_CAP = 12;

const family = (sourceId: string) => REGISTRY.find((m) => m.id === sourceId)?.family ?? sourceId;

export interface BoardNodeOut {
  id: string;
  kind: LayoutNode["kind"];
  ref_id: string | null;
  label: string;
  body: string | null;
  x: number;
  y: number;
  pinned: boolean;
  hidden: boolean;
  group: string | null;
  time: string | null;
  record?: Record<string, unknown> | null;
  event?: Record<string, unknown> | null;
}

export async function listBoards(ctx: RequestContext) {
  return q(
    `SELECT b.id, b.title, b.question, b.run_id, b.layout, b.updated_at, b.created_at,
            (SELECT count(*)::int FROM board_nodes n WHERE n.board_id = b.id AND n.kind = 'record' AND NOT n.hidden) AS records,
            (SELECT count(*)::int FROM board_nodes n WHERE n.board_id = b.id AND n.kind = 'event' AND NOT n.hidden) AS events
       FROM boards b WHERE b.workspace_id = $1 ORDER BY b.updated_at DESC LIMIT 50`,
    [ctx.workspaceId],
  );
}

/** Build a board from a search run snapshot: question → source families → result cards → events, with typed, sourced edges. */
export async function createBoardFromRun(ctx: RequestContext, runId: string | null, title?: string, recordIds?: string[]) {
  let question = title ?? "Untitled investigation";
  let hits: { id: string; source_id: string; title: string; published_at: string | null; original_record_id: string | null }[] = [];
  if (recordIds?.length) {
    // Pinned selection: only the records the analyst chose, scoped to this workspace.
    if (runId) {
      const run = await q1<{ plan: { originalText?: string } }>(`SELECT plan FROM search_runs WHERE id = $1 AND workspace_id = $2`, [runId, ctx.workspaceId]);
      if (!run) throw new AppError("not_found", "Search run not found in this workspace.");
      if (!title) question = run.plan.originalText?.trim() || question;
    }
    hits = await q(
      `SELECT r.id, r.source_id, r.title, r.published_at, r.original_record_id FROM source_records r
        WHERE r.workspace_id = $1 AND r.id = ANY($2::text[]) ORDER BY r.published_at DESC NULLS LAST LIMIT $3`,
      [ctx.workspaceId, recordIds, BOARD_RECORD_CAP],
    );
    if (!hits.length) throw new AppError("not_found", "None of the selected records are in this workspace.");
  } else if (runId) {
    const run = await q1<{ plan: { originalText?: string } }>(`SELECT plan FROM search_runs WHERE id = $1 AND workspace_id = $2`, [runId, ctx.workspaceId]);
    if (!run) throw new AppError("not_found", "Search run not found in this workspace.");
    question = run.plan.originalText?.trim() || question;
    hits = await q(
      `SELECT r.id, r.source_id, r.title, r.published_at, r.original_record_id
         FROM search_hits h JOIN source_records r ON r.id = h.record_id
        WHERE h.run_id = $1 AND r.workspace_id = $2 ORDER BY h.rank LIMIT $3`,
      [runId, ctx.workspaceId, BOARD_RECORD_CAP],
    );
  }
  const boardId = newId("brd");
  const nodes: (LayoutNode & { label: string; ref_id: string | null })[] = [];
  const qNode = { id: newId("bn"), kind: "question" as const, label: question.slice(0, 500), ref_id: null, x: 0, y: 0 };
  nodes.push(qNode);
  const fams = Array.from(new Set(hits.map((h) => family(h.source_id)))).sort();
  const famNode = new Map<string, string>();
  for (const f of fams) {
    const id = newId("bn");
    famNode.set(f, id);
    nodes.push({ id, kind: "source-group", group: f, label: f, ref_id: f, x: 0, y: 0 });
  }
  const recNode = new Map<string, string>();
  for (const h of hits) {
    const id = newId("bn");
    recNode.set(h.id, id);
    nodes.push({ id, kind: "record", group: family(h.source_id), time: h.published_at, label: h.title.slice(0, 500), ref_id: h.id, x: 0, y: 0 });
  }
  const ev = hits.length
    ? await q<{ event_id: string; record_id: string; role: string; method: string; rationale: string; title: string; occurred_start: string | null }>(
        `SELECT ee.event_id, ee.record_id, ee.role, ee.method, ee.rationale, e.title, e.occurred_start
           FROM event_evidence ee JOIN events e ON e.id = ee.event_id
          WHERE e.workspace_id = $1 AND ee.record_id = ANY($2::text[])`,
        [ctx.workspaceId, hits.map((h) => h.id)],
      )
    : [];
  const eventIds = Array.from(new Set(ev.map((e) => e.event_id))).slice(0, EVENT_CAP);
  const evNode = new Map<string, string>();
  for (const eid of eventIds) {
    const e = ev.find((x) => x.event_id === eid)!;
    const id = newId("bn");
    evNode.set(eid, id);
    nodes.push({ id, kind: "event", label: e.title.slice(0, 500), ref_id: eid, time: e.occurred_start, x: 0, y: 0 });
  }
  const edges: { from: string; to: string; rel: string; support: string | null; rationale: string; method: "fixture" | "deterministic" | "analyst" }[] = [];
  for (const f of fams) edges.push({ from: qNode.id, to: famNode.get(f)!, rel: "related", support: null, rationale: `${hits.filter((h) => family(h.source_id) === f).length} result(s) from this source family in the search snapshot`, method: "deterministic" });
  for (const h of hits) edges.push({ from: recNode.get(h.id)!, to: famNode.get(family(h.source_id))!, rel: "from-source", support: h.id, rationale: "Record published by this source family", method: "deterministic" });
  for (const e of ev) {
    const to = evNode.get(e.event_id);
    const from = recNode.get(e.record_id);
    if (!to || !from) continue;
    const rel = e.role === "disputes" ? "disputes-event" : e.role === "corrects" ? "corrects" : e.role === "duplicate" ? "duplicate-of" : "describes-event";
    edges.push({ from, to, rel, support: e.record_id, rationale: e.rationale.slice(0, 300), method: e.method as "fixture" | "deterministic" | "analyst" });
  }
  for (const h of hits) {
    if (h.original_record_id && recNode.has(h.original_record_id)) {
      edges.push({ from: recNode.get(h.id)!, to: recNode.get(h.original_record_id)!, rel: "duplicate-of", support: h.id, rationale: "Syndicated copy of the original report (same source family counts once)", method: "deterministic" });
    }
  }
  // Explicit record↔record links already established in this workspace (fixture or analyst-reviewed).
  if (hits.length) {
    const links = await q<{ from_id: string; to_id: string; rel: string; evidence_record_id: string | null; rationale: string; method: string; reviewed: boolean }>(
      `SELECT from_id, to_id, rel, evidence_record_id, rationale, method, reviewed FROM links
        WHERE workspace_id = $1 AND notebook_id IS NULL AND from_type = 'record' AND to_type = 'record'
          AND from_id = ANY($2::text[]) AND to_id = ANY($2::text[]) AND rel IN ('supports','contradicts','duplicate-of','cites','corrects')`,
      [ctx.workspaceId, hits.map((h) => h.id)],
    );
    for (const l of links) edges.push({ from: recNode.get(l.from_id)!, to: recNode.get(l.to_id)!, rel: l.rel, support: l.evidence_record_id, rationale: l.rationale.slice(0, 300), method: l.method as "fixture" | "deterministic" | "analyst" });
  }
  const placed = layoutBoard(nodes, "radial");
  await tx(async (c) => {
    await q(`INSERT INTO boards (id, workspace_id, title, question, run_id, layout, created_by) VALUES ($1,$2,$3,$4,$5,'radial',$6)`, [boardId, ctx.workspaceId, question.slice(0, 200), question, runId, ctx.actor], c);
    for (const n of placed) {
      await q(`INSERT INTO board_nodes (id, board_id, kind, ref_id, label, x, y) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [n.id, boardId, n.kind, n.ref_id, n.label, n.x, n.y], c);
    }
    const seen = new Set<string>();
    for (const e of edges) {
      const k = `${e.from}|${e.to}|${e.rel}`;
      if (seen.has(k)) continue;
      seen.add(k);
      await q(
        `INSERT INTO board_edges (id, board_id, from_node, to_node, rel, support_record_id, rationale, method, reviewed) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [newId("be"), boardId, e.from, e.to, e.rel, e.support, e.rationale, e.method, e.method === "fixture"],
        c,
      );
    }
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "board.create", targetType: "board", targetId: boardId, result: `${hits.length} records`, mode: ctx.mode }, c);
  });
  return boardId;
}

async function owned(ctx: RequestContext, boardId: string) {
  const b = await q1<{ id: string; title: string; question: string | null; run_id: string | null; layout: BoardLayout; updated_at: string; created_at: string }>(
    `SELECT id, title, question, run_id, layout, updated_at, created_at FROM boards WHERE id = $1 AND workspace_id = $2`,
    [boardId, ctx.workspaceId],
  );
  if (!b) throw new AppError("not_found", "Board not found in this workspace.");
  return b;
}

export async function getBoard(ctx: RequestContext, boardId: string) {
  const board = await owned(ctx, boardId);
  const nodes = await q<BoardNodeOut>(
    `SELECT n.id, n.kind, n.ref_id, n.label, n.body, n.x, n.y, n.pinned, n.hidden,
            CASE WHEN n.kind = 'record' THEN json_build_object(
              'id', r.id, 'source_id', r.source_id, 'title', r.title, 'publisher', r.publisher, 'source_type', r.source_type,
              'published_at', r.published_at, 'occurred_start', r.occurred_start, 'occurred_precision', r.occurred_precision,
              'evidence_state', r.evidence_state, 'record_status', r.record_status, 'canonical_url', r.canonical_url,
              'excerpt', r.excerpt, 'location_label', r.location_label, 'location_type', r.location_type, 'synthetic', r.synthetic,
              'current_version', r.current_version, 'syndication_group', r.syndication_group) END AS record,
            CASE WHEN n.kind = 'event' THEN json_build_object(
              'id', e.id, 'title', e.title, 'state', e.state, 'event_type', e.event_type, 'occurred_start', e.occurred_start,
              'occurred_precision', e.occurred_precision, 'location_label', e.location_label, 'synthetic', e.synthetic) END AS event
       FROM board_nodes n
       LEFT JOIN source_records r ON n.kind = 'record' AND r.id = n.ref_id AND r.workspace_id = $2
       LEFT JOIN events e ON n.kind = 'event' AND e.id = n.ref_id AND e.workspace_id = $2
      WHERE n.board_id = $1
      ORDER BY n.kind, n.id`,
    [boardId, ctx.workspaceId],
  );
  // A referenced record or event that was deleted (retention, rights) disappears from the board rather than lingering.
  const live = nodes.filter((n) => (n.kind === "record" ? !!n.record : n.kind === "event" ? !!n.event : true));
  for (const n of live) {
    const r = n.record as { source_id?: string; published_at?: string | null } | null;
    n.group = n.kind === "record" && r?.source_id ? family(r.source_id) : n.kind === "source-group" ? n.ref_id : null;
    n.time = n.kind === "record" ? (r?.published_at ?? null) : n.kind === "event" ? ((n.event as { occurred_start?: string | null })?.occurred_start ?? null) : null;
  }
  const ids = new Set(live.map((n) => n.id));
  const edges = (
    await q<{ id: string; from_node: string; to_node: string; rel: string; support_record_id: string | null; rationale: string; method: string; reviewed: boolean; hidden: boolean; support_title: string | null }>(
      `SELECT be.id, be.from_node, be.to_node, be.rel, be.support_record_id, be.rationale, be.method, be.reviewed, be.hidden, r.title AS support_title
         FROM board_edges be LEFT JOIN source_records r ON r.id = be.support_record_id
        WHERE be.board_id = $1`,
      [boardId],
    )
  ).filter((e) => ids.has(e.from_node) && ids.has(e.to_node));
  return { board, nodes: live, edges, mode: ctx.mode };
}

export async function updateBoard(
  ctx: RequestContext,
  boardId: string,
  patch: { title?: string; layout?: BoardLayout; nodes?: { id: string; x: number; y: number; pinned?: boolean; hidden?: boolean }[] },
) {
  await owned(ctx, boardId);
  await tx(async (c) => {
    if (patch.title) await q(`UPDATE boards SET title = $2 WHERE id = $1`, [boardId, patch.title], c);
    if (patch.layout) await q(`UPDATE boards SET layout = $2 WHERE id = $1`, [boardId, patch.layout], c);
    for (const n of patch.nodes ?? []) {
      await q(
        `UPDATE board_nodes SET x = $3, y = $4, pinned = coalesce($5, pinned), hidden = coalesce($6, hidden) WHERE id = $2 AND board_id = $1`,
        [boardId, n.id, n.x, n.y, n.pinned ?? null, n.hidden ?? null],
        c,
      );
    }
    await q(`UPDATE boards SET updated_at = now() WHERE id = $1`, [boardId], c);
  });
  return { ok: true };
}

export async function addNote(ctx: RequestContext, boardId: string, n: { label: string; body?: string | null; x: number; y: number; attachTo?: string | null }) {
  await owned(ctx, boardId);
  const id = newId("bn");
  await tx(async (c) => {
    await q(`INSERT INTO board_nodes (id, board_id, kind, ref_id, label, body, x, y, pinned) VALUES ($1,$2,'note',$1,$3,$4,$5,$6,true)`, [id, boardId, n.label, n.body ?? null, n.x, n.y], c);
    if (n.attachTo) {
      const t = await q1(`SELECT 1 FROM board_nodes WHERE id = $1 AND board_id = $2`, [n.attachTo, boardId], c);
      if (!t) throw new AppError("validation_failed", "Attach target is not on this board.");
      await q(`INSERT INTO board_edges (id, board_id, from_node, to_node, rel, rationale, method, reviewed) VALUES ($1,$2,$3,$4,'note-on','Analyst note (your words, not a source)','analyst',true)`, [newId("be"), boardId, id, n.attachTo], c);
    }
    await q(`UPDATE boards SET updated_at = now() WHERE id = $1`, [boardId], c);
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "board.note", targetType: "board", targetId: boardId, result: "added", mode: ctx.mode }, c);
  });
  return { id };
}

export async function updateEdge(ctx: RequestContext, boardId: string, edgeId: string, p: { reviewed?: boolean; hidden?: boolean }) {
  await owned(ctx, boardId);
  const r = await q(`UPDATE board_edges SET reviewed = coalesce($3, reviewed), hidden = coalesce($4, hidden) WHERE id = $2 AND board_id = $1 RETURNING id`, [boardId, edgeId, p.reviewed ?? null, p.hidden ?? null]);
  if (!r.length) throw new AppError("not_found", "Link not found on this board.");
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "board.edge", targetType: "board", targetId: boardId, result: JSON.stringify(p), mode: ctx.mode });
  return { ok: true };
}

export async function deleteBoard(ctx: RequestContext, boardId: string) {
  await owned(ctx, boardId);
  await q(`DELETE FROM boards WHERE id = $1 AND workspace_id = $2`, [boardId, ctx.workspaceId]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "board.delete", targetType: "board", targetId: boardId, result: "deleted", mode: ctx.mode });
  return { ok: true };
}


/** Pin records onto an existing board. Adds the record card and its source-family card; never deletes or edits sources. */
export async function pinRecords(ctx: RequestContext, boardId: string, recordIds: string[]) {
  await owned(ctx, boardId);
  const recs = await q<{ id: string; source_id: string; title: string }>(
    `SELECT id, source_id, title FROM source_records WHERE workspace_id = $1 AND id = ANY($2::text[]) LIMIT 50`,
    [ctx.workspaceId, recordIds],
  );
  if (!recs.length) throw new AppError("not_found", "None of the selected records are in this workspace.");
  const existing = await q<{ id: string; kind: string; ref_id: string | null; x: number; y: number }>(`SELECT id, kind, ref_id, x, y FROM board_nodes WHERE board_id = $1`, [boardId]);
  const byRef = new Map(existing.map((n) => [`${n.kind}:${n.ref_id}`, n]));
  const maxY = existing.reduce((m, n) => Math.max(m, n.y), 0);
  let added = 0;
  await tx(async (c) => {
    let i = 0;
    for (const r of recs) {
      if (byRef.has(`record:${r.id}`)) continue;
      const f = family(r.source_id);
      let fam = byRef.get(`source-group:${f}`);
      if (!fam) {
        const id = newId("bn");
        await q(`INSERT INTO board_nodes (id, board_id, kind, ref_id, label, x, y, pinned) VALUES ($1,$2,'source-group',$3,$3,$4,$5,true)`, [id, boardId, f, -300, maxY + 200 + i * 140], c);
        fam = { id, kind: "source-group", ref_id: f, x: -300, y: maxY + 200 + i * 140 };
        byRef.set(`source-group:${f}`, fam);
      }
      const nid = newId("bn");
      await q(`INSERT INTO board_nodes (id, board_id, kind, ref_id, label, x, y, pinned) VALUES ($1,$2,'record',$3,$4,$5,$6,true)`, [nid, boardId, r.id, r.title.slice(0, 500), 60 + (i % 3) * 280, maxY + 200 + Math.floor(i / 3) * 150], c);
      await q(
        `INSERT INTO board_edges (id, board_id, from_node, to_node, rel, support_record_id, rationale, method, reviewed) VALUES ($1,$2,$3,$4,'from-source',$5,'Record published by this source family','deterministic',false)`,
        [newId("be"), boardId, nid, fam.id, r.id],
        c,
      );
      byRef.set(`record:${r.id}`, { id: nid, kind: "record", ref_id: r.id, x: 0, y: 0 });
      i++;
      added++;
    }
    await q(`UPDATE boards SET updated_at = now() WHERE id = $1`, [boardId], c);
    await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "board.pin", targetType: "board", targetId: boardId, result: `${added} records`, mode: ctx.mode }, c);
  });
  return { added, alreadyOnBoard: recs.length - added };
}
