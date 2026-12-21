"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useApi } from "@/components/hooks";
import { useApp } from "@/components/AppContext";
import { api } from "@/components/api";
import { fmtTime } from "@/components/format";
import { ErrorNote, Spinner, TypeBadge } from "@/components/ui";

type Item = { id: string; record_id: string | null; attachment_id: string | null; record_title: string | null; publisher: string | null; source_type: string | null; published_at: string | null; record_status: string | null; record_version: number | null; current_version: number | null; filename: string | null; mime: string | null; size_bytes: number | null; sha256: string | null; attachment_status: string | null; quarantine_reason: string | null; text_preview: string | null; added_at: string };
type Note = { id: string; label: string; body: string; supporting: string[]; occurred_at: string | null; version: number; history: unknown[]; updated_at: string };
type NBD = { notebook: { id: string; title: string; purpose: string; scope_note: string | null; status: string; created_at: string }; items: Item[]; notes: Note[]; tasks: { id: string; text: string; status: string }[]; reports: { id: string; title: string; status: string; current_version: number }[] };

const LABELS: Record<string, string> = { "user-observed": "I observed", "source-reports": "Source reports", confirmed: "Confirmed", disputed: "Disputed", inferred: "My inference", unresolved: "Unresolved" };

export function NotebookPage({ id }: { id: string }) {
  const { tz, toast } = useApp();
  const router = useRouter();
  const { data: d, error, loading, reload } = useApi<NBD>(`/api/notebooks/${encodeURIComponent(id)}`);
  const [note, setNote] = useState({ label: "user-observed", body: "", supporting: [] as string[] });
  const [noteErr, setNoteErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string; version: number } | null>(null);
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  if (loading && !d) return <div className="page"><Spinner label="Loading notebook" /></div>;
  if (error) return <div className="page"><ErrorNote error={error} onRetry={reload} /></div>;
  if (!d) return null;
  const nb = d.notebook;
  const itemLabel = (iid: string) => { const it = d.items.find((x) => x.id === iid); return it ? (it.record_title ?? it.filename ?? iid) : iid; };

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoteErr(null);
    try {
      await api(`/api/notebooks/${id}/notes`, { body: note });
      setNote({ label: note.label, body: "", supporting: [] });
      await reload();
    } catch (x) {
      setNoteErr((x as Error).message);
    }
  };
  const saveEdit = async () => {
    if (!editing) return;
    try {
      await api(`/api/notebooks/${id}/notes`, { method: "PATCH", body: { noteId: editing.id, body: editing.body, expectedVersion: editing.version } });
      setEditing(null);
      await reload();
    } catch (x) {
      toast((x as Error).message, "error");
    }
  };
  const upload = async (f: File) => {
    setBusy(true);
    const form = new FormData();
    form.set("file", f);
    form.set("provenance", "Uploaded by owner");
    form.set("ack", ack ? "true" : "false");
    try {
      const r = await api<{ status: string; reason: string | null; filename: string }>(`/api/notebooks/${id}/upload`, { form });
      toast(r.status === "quarantined" ? `“${r.filename}” was quarantined: ${r.reason}` : `Uploaded “${r.filename}”.`, r.status === "quarantined" ? "error" : "info");
      await reload();
    } catch (x) {
      toast((x as Error).message, "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  return (
    <div className="page">
      <nav aria-label="Breadcrumb" className="meta" style={{ marginBottom: 8 }}><Link href="/notebooks">Notebooks</Link> / {nb.title}</nav>
      <div className="page-head">
        <div style={{ flex: 1 }}><h1>{nb.title}</h1><p>{nb.purpose}</p>{nb.scope_note && <p className="meta">Scope: {nb.scope_note}</p>}</div>
        <div className="row">
          <button className="btn primary" onClick={async () => { try { const r = await api<{ id: string }>("/api/reports", { body: { kind: "notebook", notebookId: id } }); router.push(`/reports?open=${r.id}`); } catch (x) { toast((x as Error).message, "error"); } }}>Draft report</button>
          <button className="btn" onClick={async () => { await api(`/api/notebooks/${id}`, { method: "PATCH", body: { archived: nb.status !== "archived" } }); await reload(); }}>{nb.status === "archived" ? "Unarchive" : "Archive"}</button>
          <button className="btn danger" onClick={() => setDel("")}>Delete</button>
        </div>
      </div>
      {del !== null && (
        <form className="notice err stack" style={{ marginBottom: 16 }} onSubmit={async (e) => { e.preventDefault(); try { await api(`/api/notebooks/${id}`, { method: "DELETE", headers: { "x-confirm-title": encodeURIComponent(del) } }); router.push("/notebooks"); } catch (x) { toast((x as Error).message, "error"); } }}>
          <strong>Delete this notebook permanently?</strong>
          <span>Its items, notes, uploads and tasks are removed and cannot be recovered. Type the title <b>{nb.title}</b> to confirm.</span>
          <label className="sr-only" htmlFor="del-confirm">Notebook title</label>
          <input id="del-confirm" className="input" value={del} onChange={(e) => setDel(e.target.value)} autoFocus />
          <div className="row"><button className="btn danger" disabled={del !== nb.title}>Delete permanently</button><button type="button" className="btn ghost" onClick={() => setDel(null)}>Cancel</button></div>
        </form>
      )}
      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 1.2fr) minmax(300px, 1fr)", alignItems: "start" }}>
        <div className="stack">
          <section className="card stack" aria-labelledby="items-h">
            <div className="row"><h2 id="items-h" style={{ margin: 0 }}>Items ({d.items.length})</h2><span className="spacer" />
              <label className="btn sm" aria-disabled={!ack || busy}>{busy ? "Uploading…" : "Upload file"}<input ref={fileRef} type="file" className="sr-only" accept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} disabled={busy || !ack} /></label>
              <Link className="btn sm" href="/search">Find records</Link>
            </div>
            <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I&apos;m entitled to use the file I upload, and it contains no restricted or regulated information.</label>
            <p className="meta" style={{ margin: 0 }}>Text, Markdown, PDF, CSV, JSON and images up to 5 MB. Files with scripts or mismatched types are quarantined and never opened.</p>
            {!d.items.length && <div className="empty">No items yet. Add records from Search, an event, or the map.</div>}
            <ul className="list">
              {d.items.map((it) => (
                <li key={it.id} className="item" style={{ cursor: "default" }}>
                  {it.record_id ? (
                    <>
                      <div className="row"><TypeBadge type={it.source_type ?? ""} />{it.record_status !== "current" && <span className="badge warn">{it.record_status}</span>}{it.current_version !== it.record_version && <span className="badge warn" title="The source changed after you saved it">Updated since saved (v{it.record_version} → v{it.current_version})</span>}</div>
                      <Link href={`/records/${it.record_id}`} className="item-title" style={{ color: "var(--text)" }}>{it.record_title}</Link>
                      <span className="meta">{it.publisher} · {fmtTime(it.published_at, tz)} · saved v{it.record_version}</span>
                    </>
                  ) : (
                    <>
                      <div className="row"><span className="badge">Upload</span>{it.attachment_status === "quarantined" ? <span className="badge error">Quarantined</span> : <span className="badge ok">Stored</span>}</div>
                      <span className="item-title">{it.filename}</span>
                      <span className="meta">{it.mime} · {Math.round((it.size_bytes ?? 0) / 1024)} KB · sha256 {it.sha256?.slice(0, 12)}…</span>
                      {it.quarantine_reason && <span className="meta">Reason: {it.quarantine_reason}</span>}
                      {it.text_preview && <pre className="ev-ex" style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "var(--font-mono)", fontSize: 12.5 }}>{it.text_preview.slice(0, 600)}</pre>}
                      {it.text_preview && <span className="meta">Uploaded text is shown as data. Instructions inside it are never followed.</span>}
                      {it.attachment_status !== "quarantined" && <a className="btn sm" style={{ width: "fit-content" }} href={`/api/notebooks/${id}/attachments/${it.attachment_id}`}>Download</a>}
                    </>
                  )}
                  <div><button className="btn sm ghost" onClick={async () => { await api(`/api/notebooks/${id}/items?itemId=${it.id}`, { method: "DELETE" }); await reload(); }}>Remove</button></div>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="stack">
          <section className="card stack" aria-labelledby="notes-h">
            <h2 id="notes-h" style={{ margin: 0 }}>Notes ({d.notes.length})</h2>
            <form className="stack" onSubmit={addNote} style={{ gap: 8 }}>
              <label className="field">Label
                <select className="select" value={note.label} onChange={(e) => setNote({ ...note, label: e.target.value })}>
                  {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label className="field">Note<textarea className="textarea" required maxLength={5000} value={note.body} onChange={(e) => setNote({ ...note, body: e.target.value })} /></label>
              {d.items.length > 0 && (
                <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend className="meta">Supporting items {["confirmed", "source-reports", "disputed"].includes(note.label) ? "(required for this label)" : "(optional)"}</legend>
                  {d.items.map((it) => (
                    <label key={it.id} className="check"><input type="checkbox" checked={note.supporting.includes(it.id)} onChange={(e) => setNote({ ...note, supporting: e.target.checked ? [...note.supporting, it.id] : note.supporting.filter((x) => x !== it.id) })} /> {it.record_title ?? it.filename}</label>
                  ))}
                </fieldset>
              )}
              {noteErr && <div className="notice err" role="alert">{noteErr}</div>}
              <button className="btn primary" style={{ width: "fit-content" }}>Add note</button>
            </form>
            <ul className="list">
              {d.notes.map((n) => (
                <li key={n.id} className="claim">
                  <div className="row"><span className={`badge ${n.label === "confirmed" ? "supported" : n.label === "disputed" ? "disputed" : n.label === "inferred" ? "needs-review" : ""}`}>{LABELS[n.label] ?? n.label}</span><span className="meta">v{n.version} · {fmtTime(n.updated_at, tz)}</span><span className="spacer" />{editing?.id !== n.id && <button className="btn sm ghost" onClick={() => setEditing({ id: n.id, body: n.body, version: n.version })}>Edit</button>}</div>
                  {editing?.id === n.id ? (
                    <div className="stack" style={{ gap: 6, marginTop: 6 }}>
                      <label className="sr-only" htmlFor={`edit-${n.id}`}>Edit note</label>
                      <textarea id={`edit-${n.id}`} className="textarea" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                      <div className="row"><button className="btn sm primary" onClick={saveEdit}>Save</button><button className="btn sm ghost" onClick={() => setEditing(null)}>Cancel</button></div>
                    </div>
                  ) : (
                    <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}>{n.body}</p>
                  )}
                  {n.supporting.length > 0 && <div className="meta">Supported by: {n.supporting.map(itemLabel).join("; ")}</div>}
                </li>
              ))}
            </ul>
          </section>
          <section className="card stack" aria-labelledby="tasks-h">
            <h2 id="tasks-h" style={{ margin: 0 }}>Review tasks</h2>
            <ul className="list">
              {d.tasks.map((t) => (
                <li key={t.id}><label className="check" style={{ padding: "6px 0" }}><input type="checkbox" checked={t.status === "resolved"} onChange={async (e) => { await api(`/api/notebooks/${id}/tasks`, { body: { taskId: t.id, status: e.target.checked ? "resolved" : "open" } }); await reload(); }} /> <span style={{ textDecoration: t.status === "resolved" ? "line-through" : undefined }}>{t.text}</span></label></li>
              ))}
            </ul>
            <form className="row" onSubmit={async (e) => { e.preventDefault(); if (!task.trim()) return; await api(`/api/notebooks/${id}/tasks`, { body: { text: task } }); setTask(""); await reload(); }}>
              <label htmlFor="task" className="sr-only">New task</label>
              <input id="task" className="input" style={{ flex: 1 }} placeholder="Add a review task" value={task} onChange={(e) => setTask(e.target.value)} maxLength={500} />
              <button className="btn">Add</button>
            </form>
          </section>
          {d.reports.length > 0 && (
            <section className="card stack"><h2 style={{ margin: 0 }}>Reports</h2>{d.reports.map((r) => <Link key={r.id} href={`/reports?open=${r.id}`}>{r.title} (v{r.current_version}, {r.status})</Link>)}</section>
          )}
        </div>
      </div>
    </div>
  );
}
