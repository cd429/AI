import { z } from "zod";
import { q, q1, tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { newId, sha256 } from "@/lib/ids";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import type { RequestContext } from "@/lib/context";

export const NotebookCreate = z.object({
  title: z.string().trim().min(1).max(120),
  purpose: z.string().trim().min(10).max(1000),
  scopeNote: z.string().trim().max(1000).optional(),
  entitlementAck: z.literal(true),
  nonSensitiveAck: z.literal(true),
  retentionDays: z.number().int().min(1).max(3650).optional(),
});

export const NOTE_LABELS = ["user-observed", "source-reports", "confirmed", "disputed", "inferred", "unresolved"] as const;
export const NoteCreate = z.object({
  label: z.enum(NOTE_LABELS),
  body: z.string().trim().min(1).max(5000),
  supporting: z.array(z.string().max(40)).max(20).default([]),
  occurredAt: z.string().datetime().nullable().optional(),
  occurredPrecision: z.enum(["exact", "approximate", "date", "unknown"]).optional(),
});
export const NoteUpdate = NoteCreate.partial().extend({ expectedVersion: z.number().int().positive() });

async function own(ctx: RequestContext, id: string) {
  const nb = await q1<{ id: string; title: string; status: string; version: number }>(`SELECT id, title, status, version FROM notebooks WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  if (!nb) throw new AppError("not_found", "Notebook not found.");
  return nb;
}

export async function listNotebooks(ctx: RequestContext) {
  return q(
    `SELECT n.id, n.title, n.purpose, n.status, n.created_at, n.updated_at,
            (SELECT count(*) FROM notebook_items i WHERE i.notebook_id = n.id)::int AS items,
            (SELECT count(*) FROM notes x WHERE x.notebook_id = n.id)::int AS notes,
            (SELECT count(*) FROM review_tasks t WHERE t.notebook_id = n.id AND t.status = 'open')::int AS open_tasks
       FROM notebooks n WHERE n.workspace_id = $1 ORDER BY n.status, n.updated_at DESC`,
    [ctx.workspaceId],
  );
}

export async function createNotebook(ctx: RequestContext, input: z.infer<typeof NotebookCreate>) {
  const id = newId("nb");
  await q(`INSERT INTO notebooks (id, workspace_id, title, purpose, scope_note, entitlement_ack, retention_days) VALUES ($1,$2,$3,$4,$5,true,$6)`, [id, ctx.workspaceId, input.title, input.purpose, input.scopeNote ?? null, input.retentionDays ?? null]);
  await q(`INSERT INTO review_tasks (id, notebook_id, text) VALUES ($1,$2,'Review all claims before exporting'),($3,$2,'If official records are needed, request them through the appropriate agency process (no automated requests)')`, [newId("tsk"), id, newId("tsk")]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "notebook.create", targetType: "notebook", targetId: id, result: "ok", mode: ctx.mode });
  return { id };
}

export async function getNotebook(ctx: RequestContext, id: string) {
  const nb = await q1(`SELECT id, title, purpose, scope_note, classification, retention_days, status, version, created_at, updated_at FROM notebooks WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]);
  if (!nb) throw new AppError("not_found", "Notebook not found.");
  const items = await q(
    `SELECT i.id, i.tags, i.added_at, i.record_version, i.record_id, i.attachment_id,
            r.title AS record_title, r.publisher, r.source_type, r.canonical_url, r.published_at, r.occurred_start, r.occurred_precision,
            r.evidence_state, r.record_status, r.current_version, r.rights, r.excerpt,
            a.filename, a.mime, a.size_bytes, a.sha256, a.status AS attachment_status, a.quarantine_reason, a.text_preview, a.provenance, a.user_supplied_time, a.created_at AS imported_at
       FROM notebook_items i
       LEFT JOIN source_records r ON r.id = i.record_id
       LEFT JOIN attachments a ON a.id = i.attachment_id
      WHERE i.notebook_id = $1 ORDER BY i.added_at, i.id`,
    [id],
  );
  const notes = await q(`SELECT id, label, body, supporting, occurred_at, occurred_precision, version, history, created_at, updated_at FROM notes WHERE notebook_id = $1 ORDER BY coalesce(occurred_at, created_at), id`, [id]);
  const tasks = await q(`SELECT id, text, status, resolution_item_id, created_at, resolved_at FROM review_tasks WHERE notebook_id = $1 ORDER BY created_at, id`, [id]);
  const reports = await q(`SELECT id, title, status, current_version, updated_at FROM reports WHERE notebook_id = $1 AND workspace_id = $2 ORDER BY updated_at DESC`, [id, ctx.workspaceId]);
  return { notebook: nb, items, notes, tasks, reports };
}

export async function addRecords(ctx: RequestContext, id: string, recordIds: string[]) {
  await own(ctx, id);
  const recs = await q<{ id: string; current_version: number }>(`SELECT id, current_version FROM source_records WHERE workspace_id = $1 AND id = ANY($2)`, [ctx.workspaceId, recordIds.slice(0, 50)]);
  let added = 0;
  for (const r of recs) {
    const res = await q(`INSERT INTO notebook_items (id, notebook_id, record_id, record_version) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [newId("nbi"), id, r.id, r.current_version]);
    added += res.length;
  }
  await q(`UPDATE notebooks SET updated_at = now() WHERE id = $1`, [id]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "notebook.add_records", targetType: "notebook", targetId: id, result: `${added} added`, mode: ctx.mode });
  return { added, rejected: recordIds.length - recs.length };
}

export async function removeItem(ctx: RequestContext, id: string, itemId: string) {
  await own(ctx, id);
  await q(`DELETE FROM notebook_items WHERE id = $1 AND notebook_id = $2`, [itemId, id]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "notebook.remove_item", targetType: "notebook", targetId: id, result: "ok", mode: ctx.mode });
}

export async function addNote(ctx: RequestContext, id: string, input: z.infer<typeof NoteCreate>) {
  await own(ctx, id);
  const valid = await q<{ id: string }>(`SELECT id FROM notebook_items WHERE notebook_id = $1 AND id = ANY($2)`, [id, input.supporting]);
  if (["confirmed", "source-reports", "disputed"].includes(input.label) && valid.length === 0) {
    throw new AppError("validation_failed", "A note labeled “confirmed”, “source reports” or “disputed” must cite at least one notebook item.", { fields: { supporting: "required for this label" } });
  }
  const nid = newId("note");
  await q(`INSERT INTO notes (id, notebook_id, label, body, supporting, occurred_at, occurred_precision) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [nid, id, input.label, input.body, valid.map((v) => v.id), input.occurredAt ?? null, input.occurredPrecision ?? null]);
  await q(`UPDATE notebooks SET updated_at = now() WHERE id = $1`, [id]);
  return { id: nid };
}

/** Optimistic concurrency: a stale expectedVersion returns 409 and never overwrites a newer change. History is appended. */
export async function updateNote(ctx: RequestContext, id: string, noteId: string, input: z.infer<typeof NoteUpdate>) {
  await own(ctx, id);
  return tx(async (c) => {
    const cur = await q1<{ version: number; label: string; body: string; history: unknown[] }>(`SELECT version, label, body, history FROM notes WHERE id = $1 AND notebook_id = $2 FOR UPDATE`, [noteId, id], c);
    if (!cur) throw new AppError("not_found", "Note not found.");
    if (cur.version !== input.expectedVersion) throw new AppError("conflict", `This note changed since you opened it (now version ${cur.version}). Reload to see the latest text.`);
    const history = [...(cur.history ?? []), { version: cur.version, label: cur.label, body: cur.body, at: new Date().toISOString() }].slice(-50);
    await q(`UPDATE notes SET label = coalesce($3, label), body = coalesce($4, body), version = version + 1, history = $5, updated_at = now() WHERE id = $1 AND notebook_id = $2`, [noteId, id, input.label ?? null, input.body ?? null, JSON.stringify(history)], c);
    return { version: cur.version + 1 };
  });
}

export async function setTask(ctx: RequestContext, id: string, input: { taskId?: string; text?: string; status?: "open" | "resolved"; resolutionItemId?: string | null }) {
  await own(ctx, id);
  if (!input.taskId) {
    if (!input.text) throw new AppError("validation_failed", "Task text required.");
    const tid = newId("tsk");
    await q(`INSERT INTO review_tasks (id, notebook_id, text) VALUES ($1,$2,$3)`, [tid, id, input.text.slice(0, 500)]);
    return { id: tid };
  }
  await q(`UPDATE review_tasks SET status = coalesce($3, status), resolution_item_id = $4, resolved_at = CASE WHEN $3 = 'resolved' THEN now() ELSE NULL END WHERE id = $1 AND notebook_id = $2`, [input.taskId, id, input.status ?? null, input.resolutionItemId ?? null]);
  return { id: input.taskId };
}

export async function archiveNotebook(ctx: RequestContext, id: string, archived: boolean) {
  await own(ctx, id);
  await q(`UPDATE notebooks SET status = $2, updated_at = now() WHERE id = $1`, [id, archived ? "archived" : "active"]);
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: archived ? "notebook.archive" : "notebook.restore", targetType: "notebook", targetId: id, result: "ok", mode: ctx.mode });
}

export async function deleteNotebook(ctx: RequestContext, id: string, confirmTitle: string) {
  const nb = await own(ctx, id);
  if (confirmTitle.trim() !== nb.title) throw new AppError("validation_failed", "Type the notebook title exactly to confirm deletion.");
  await q(`DELETE FROM notebooks WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId]); // cascades items, notes, tasks, attachments, blobs, notebook links
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "notebook.delete", targetType: "notebook", targetId: id, result: "ok", mode: ctx.mode });
}

// ---------------- Uploads ----------------
const ALLOWED: { mime: string; ext: RegExp; magic: (b: Buffer) => boolean }[] = [
  { mime: "application/pdf", ext: /\.pdf$/i, magic: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  { mime: "text/plain", ext: /\.(txt|text|log)$/i, magic: (b) => isText(b) },
  { mime: "text/markdown", ext: /\.(md|markdown)$/i, magic: (b) => isText(b) },
  { mime: "text/csv", ext: /\.csv$/i, magic: (b) => isText(b) },
  { mime: "application/json", ext: /\.json$/i, magic: (b) => isText(b) && validJson(b) },
  { mime: "image/png", ext: /\.png$/i, magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", ext: /\.jpe?g$/i, magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

function isText(b: Buffer) {
  const s = b.subarray(0, 8192);
  if (s.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(s.length < b.length ? s.subarray(0, s.lastIndexOf(0x0a) > 0 ? s.lastIndexOf(0x0a) : s.length) : s);
    return true;
  } catch {
    return false;
  }
}
function validJson(b: Buffer) {
  try {
    JSON.parse(b.toString("utf8"));
    return true;
  } catch {
    return false;
  }
}

export function sanitizeFilename(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/^\.+/, "").slice(0, 120) || "file";
}

const ACTIVE = [/<script\b/i, /javascript:/i, /<iframe\b/i, /\/JavaScript\s*[(<]/, /\/JS\s*[(<]/, /\/Launch\b/, /\/EmbeddedFile\b/];

export async function uploadAttachment(
  ctx: RequestContext,
  notebookId: string,
  file: { name: string; bytes: Buffer; declaredType: string },
  meta: { provenance?: string; userSuppliedTime?: string; ack: boolean },
) {
  await own(ctx, notebookId);
  if (!meta.ack) throw new AppError("validation_failed", "Confirm you are entitled to use this file and that it contains no restricted information.");
  if (file.bytes.length === 0) throw new AppError("validation_failed", "The file is empty.");
  if (file.bytes.length > env().UPLOAD_MAX_BYTES) throw new AppError("payload_too_large", `Files must be under ${Math.round(env().UPLOAD_MAX_BYTES / 1048576)} MB.`);
  const count = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM attachments WHERE notebook_id = $1`, [notebookId]);
  if ((count?.n ?? 0) >= 100) throw new AppError("validation_failed", "This notebook already has 100 attachments.");
  const filename = sanitizeFilename(file.name);
  const kind = ALLOWED.find((a) => a.ext.test(filename));
  if (!kind) throw new AppError("unsupported_media", "Allowed types: PDF, TXT, MD, CSV, JSON, PNG, JPEG. Office files, archives, HTML, SVG and executables are not accepted.");
  const sha = sha256(file.bytes);
  let status: "accepted" | "quarantined" = "accepted";
  let reason: string | null = null;
  if (!kind.magic(file.bytes)) {
    status = "quarantined";
    reason = `Content does not match a ${kind.mime} file (magic-byte check failed).`;
  } else if (ACTIVE.some((r) => r.test(file.bytes.subarray(0, 2_000_000).toString("latin1")))) {
    status = "quarantined";
    reason = "Active content (script, JavaScript action, launch or embedded file) detected; kept in quarantine and not previewed.";
  }
  let preview: string | null = null;
  if (status === "accepted" && kind.mime.startsWith("text/") || (status === "accepted" && kind.mime === "application/json")) {
    preview = file.bytes.toString("utf8").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, 4000);
  } else if (status === "accepted" && kind.mime === "application/pdf") {
    preview = "PDF stored. Local text extraction is not installed; open the original to read it.";
  } else if (status === "accepted") {
    preview = "Image stored. No metadata, location or face analysis is performed.";
  }
  const id = newId("att");
  const itemId = newId("nbi");
  await tx(async (c) => {
    await q(
      `INSERT INTO attachments (id, workspace_id, notebook_id, filename, mime, size_bytes, sha256, storage_key, text_preview, provenance, user_supplied_time, status, quarantine_reason, imported_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$1,$8,$9,$10,$11,$12,$13)`,
      [id, ctx.workspaceId, notebookId, filename, kind.mime, file.bytes.length, sha, preview, meta.provenance?.slice(0, 500) ?? null, meta.userSuppliedTime?.slice(0, 100) ?? null, status, reason, ctx.actor],
      c,
    );
    await q(`INSERT INTO attachment_blobs (attachment_id, bytes) VALUES ($1,$2)`, [id, file.bytes], c);
    await q(`INSERT INTO notebook_items (id, notebook_id, attachment_id) VALUES ($1,$2,$3)`, [itemId, notebookId, id], c);
    await q(`UPDATE notebooks SET updated_at = now() WHERE id = $1`, [notebookId], c);
  });
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "notebook.upload", targetType: "attachment", targetId: id, result: status, mode: ctx.mode });
  return { id, itemId, status, reason, sha256: sha, mime: kind.mime, size: file.bytes.length, filename };
}

export async function readAttachment(ctx: RequestContext, notebookId: string, attachmentId: string) {
  const a = await q1<{ filename: string; mime: string; status: string; bytes: Buffer }>(
    `SELECT a.filename, a.mime, a.status, b.bytes FROM attachments a JOIN attachment_blobs b ON b.attachment_id = a.id WHERE a.id = $1 AND a.notebook_id = $2 AND a.workspace_id = $3`,
    [attachmentId, notebookId, ctx.workspaceId],
  );
  if (!a) throw new AppError("not_found", "Attachment not found.");
  if (a.status === "quarantined") throw new AppError("forbidden", "Quarantined files cannot be downloaded from the app.");
  await audit({ workspaceId: ctx.workspaceId, actor: ctx.actor, action: "notebook.download", targetType: "attachment", targetId: attachmentId, result: "ok", mode: ctx.mode });
  return a;
}
